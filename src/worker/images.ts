// Pictures made by AI, paid with credits. There are no accounts: whoever has the key of a
// wallet has its credits and its pictures, and the server only knows the hash of the key.
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { IMAGE_DAYS, IMAGE_PACKS, IMAGE_PROMPT_MAX, IMAGE_REFUSALS } from "@/core/types";
import { moderate } from "./ai";
import { sha256 } from "./auth";
import { HttpError } from "./cards";
import { clientAddress, consumeLimit, usedToday } from "./limits";
import { checkImagePix, imagesEnabled, PAYMENTS_ROOM, startImagePix } from "./pix";
import { track } from "./track";

const API = "https://openrouter.ai/api/v1/images";
const PROVIDER_TIMEOUT_MS = 120_000;
/** Longer than a job can take: two checks of 25 s, the call above, three more checks. */
const STALE_MS = 6 * 60_000;
/** A Pix code lasts 30 minutes, and the news of its payment can take a little longer. */
const CODE_MS = 35 * 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_CAP = "global:images";
const WALLET_DAILY_LIMIT = 40;
const ADDRESS_DAILY_LIMIT = 80;
/** A refused request gives the credit back but still cost us the checks, and maybe the picture. */
const REFUSED_DAILY_LIMIT = 5;
/** The pictures leave the last part of the day's safety checks to the cards. */
const CHECKS_SHARE = 0.8;
/** The last time the provider said something about our account. Only a picture proves that it works. */
const LAST_ACCOUNT_ANSWER = `SELECT error FROM ai_images WHERE status = 'done' OR error IN ('image', 'account')
  ORDER BY created_at DESC, rowid DESC LIMIT 1`;
/** This many outages in a row, inside this time, stop the sales until something works again. */
const OUTAGES = 3;
const DOWN_MS = 30 * 60_000;

/**
 * Why there is no picture. The credit is back, except after too many refused pictures in one pack.
 * text: the request was refused. image: the result was refused. check: the safety check is out.
 * cap: the day is full. down: the provider is out. account: the provider refuses our key, its
 * limit, our balance or the model. failed: anything else.
 */
type Failure = "text" | "image" | "check" | "cap" | "down" | "account" | "failed";
type Pause = "cap" | "down" | "closed";

interface ImageRow {
  id: string;
  status: "pending" | "running" | "done" | "failed" | "spent";
  prompt: string;
  error: Failure | null;
  /** Of a refused picture: how many its pack already had. */
  refusals: number | null;
}

const fileKey = (id: string) => `images/${id}`;

async function requireWallet(env: Env, request: Request): Promise<string> {
  if (!imagesEnabled(env)) throw new HttpError(404, "As imagens por IA não estão disponíveis.");
  // "key" in the name matters: Cloudflare hides the value of such headers in the logs.
  const key = request.headers.get("x-wallet-key") ?? "";
  if (!/^[0-9a-f]{64}$/.test(key)) throw new HttpError(401, "Este link de imagens não é válido.");
  return sha256(key);
}

/** Why nothing is sold now: a credit could not be used, or the owner closed the sales. */
async function pauseReason(env: Env): Promise<Pause | null> {
  if (env.AI_IMAGES !== ("on" as string)) return "closed";
  if (
    (await usedToday(env, DAILY_CAP)) >= Number(env.DAILY_IMAGE_LIMIT) ||
    (await usedToday(env, "global:moderation")) >= Math.floor(Number(env.DAILY_MODERATION_LIMIT) * CHECKS_SHARE)
  ) {
    return "cap";
  }
  // No key or no money does not pass with time: a picture or resumeSales() ends it.
  const account = await env.DB.prepare(LAST_ACCOUNT_ANSWER).first<{ error: Failure | null }>();
  if (account?.error === "account") return "down";
  const since = Date.now() - DOWN_MS;
  const { results } = await env.DB.prepare(
    `SELECT error FROM ai_images WHERE (status = 'done' OR error IN ('image', 'down')) AND updated_at > ? AND created_at > ?
     ORDER BY created_at DESC, rowid DESC LIMIT ?`,
  )
    .bind(since, since - STALE_MS, OUTAGES)
    .all<{ error: Failure | null }>();
  if (results.length === OUTAGES && results.every(({ error }) => error === "down")) return "down";
  // The same safety check serves the cards, so their failures count too.
  const unchecked = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM events WHERE name = 'moderation_unavailable' AND ts >
       max(?1, (SELECT COALESCE(MAX(ts), 0) FROM events WHERE name = 'moderation_answered'))`,
  )
    .bind(since)
    .first<{ count: number }>();
  return (unchecked?.count ?? 0) >= OUTAGES ? "down" : null;
}

/** The owner fixed the key or the balance. If not, the next picture stops the sales again. */
export async function resumeSales(env: Env) {
  const { meta } = await env.DB.prepare("UPDATE ai_images SET error = 'failed' WHERE error = 'account'").run();
  return { resumed: meta.changes > 0, pause: await pauseReason(env) };
}

/** Everything the window of the pictures shows. */
async function walletState(env: Env, wallet: string) {
  // A job that died halfway gives the credit back here, before anyone counts.
  await env.DB.prepare(
    `UPDATE ai_images SET status = 'failed', error = 'failed', updated_at = ?1
     WHERE status IN ('pending', 'running') AND updated_at < ?1 - ?2
       AND order_id IN (SELECT id FROM orders WHERE card_id = ?3)`,
  )
    .bind(Date.now(), STALE_MS, wallet)
    .run();
  const { results: orders } = await env.DB.prepare(
    `SELECT id, credits, paid_at,
       credits - (SELECT COUNT(*) FROM ai_images WHERE order_id = orders.id AND status != 'failed') AS available
     FROM orders WHERE card_id = ? AND status = 'paid' ORDER BY paid_at DESC`,
  )
    .bind(wallet)
    .all<{ id: string; credits: number; paid_at: number; available: number }>();
  const { results: images } = await env.DB.prepare(
    `SELECT ai_images.id, ai_images.status, prompt, error,
       CASE WHEN error = 'image' THEN
         (SELECT COUNT(*) FROM ai_images AS other WHERE other.order_id = ai_images.order_id AND other.error = 'image')
       END AS refusals
     FROM ai_images JOIN orders ON orders.id = ai_images.order_id
     WHERE orders.card_id = ?1 AND prompt IS NOT NULL
       AND (ai_images.status IN ('pending', 'running', 'done') OR ai_images.created_at > ?2)
     ORDER BY ai_images.created_at DESC, ai_images.rowid DESC`,
  )
    .bind(wallet, Date.now() - DAY_MS)
    .all<ImageRow>();
  const pix = await env.DB.prepare(
    `SELECT br_code, qr, expires_at, credits FROM orders
     WHERE card_id = ? AND status = 'pending' AND br_code IS NOT NULL AND expires_at > ?`,
  )
    .bind(wallet, Date.now())
    .first<{ br_code: string; qr: string; expires_at: number; credits: number }>();
  // A code that left the screen can still be paid while it lasts.
  const unpaid = await env.DB.prepare(
    "SELECT 1 FROM orders WHERE card_id = ? AND status IN ('pending', 'expired') AND charge_id IS NOT NULL AND created_at > ?",
  )
    .bind(wallet, Date.now() - CODE_MS)
    .first();
  return {
    pause: await pauseReason(env),
    credits: orders.reduce((sum, order) => sum + order.available, 0),
    orders: orders.slice(0, 10).map(({ id, credits, paid_at }) => ({ id, credits, paidAt: paid_at })),
    images,
    unpaid: unpaid !== null,
    pix: pix && { brCode: pix.br_code, qr: pix.qr, credits: pix.credits },
  };
}

export async function readWallet(env: Env, request: Request) {
  return walletState(env, await requireWallet(env, request));
}

const NOT_SELLING: Record<Pause, string> = {
  cap: "Chegamos ao limite de imagens de hoje. Nada foi cobrado. Volte amanhã.",
  down: "As imagens estão fora do ar agora. Nada foi cobrado. Tente de novo mais tarde.",
  closed: "Não estamos vendendo imagens agora. Nada foi cobrado.",
};

/** For a payment that did not show up: asks AbacatePay about every recent code. */
export async function checkPayments(env: Env, request: Request) {
  const wallet = await requireWallet(env, request);
  await checkImagePix(env, request, wallet);
  return walletState(env, wallet);
}

export async function buyImages(env: Env, request: Request, images: unknown) {
  const wallet = await requireWallet(env, request);
  const pack = IMAGE_PACKS.find((item) => item.images === images);
  if (!pack) throw new HttpError(400, "Escolha um pacote da lista.");
  const pause = await pauseReason(env);
  if (pause) throw new HttpError(503, NOT_SELLING[pause]);
  await startImagePix(env, request, wallet, pack);
  return walletState(env, wallet);
}

/** Takes one credit and leaves the rest to the job. Asking again with the same id is safe. */
export async function startImage(env: Env, request: Request, input: { id?: unknown; prompt?: unknown }) {
  const wallet = await requireWallet(env, request);
  const prompt = typeof input.prompt === "string" ? input.prompt.replace(/\s+/g, " ").trim() : "";
  if (prompt.length < 4 || prompt.length > IMAGE_PROMPT_MAX) {
    throw new HttpError(400, `Escreva o que você quer na imagem, com até ${IMAGE_PROMPT_MAX} letras.`);
  }
  const { id } = input;
  if (typeof id !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) {
    throw new HttpError(400, "Pedido inválido. Recarregue a página.");
  }
  const before = await walletState(env, wallet);
  if (before.images.some((image) => image.id === id)) return before;
  if (before.images.some(({ status }) => status === "pending" || status === "running")) {
    throw new HttpError(409, "Já tem uma imagem sendo feita. Espere ela ficar pronta.");
  }
  if (before.credits < 1) throw new HttpError(402, "Seus créditos acabaram.");
  if (before.pause === "cap") {
    throw new HttpError(503, "Chegamos ao limite de imagens de hoje. Seu crédito continua guardado. Volte amanhã.");
  }
  const refused = await env.DB.prepare(
    `SELECT COUNT(*) AS count FROM ai_images JOIN orders ON orders.id = ai_images.order_id
     WHERE orders.card_id = ? AND error IN ('text', 'image') AND ai_images.created_at > ?`,
  )
    .bind(wallet, Date.now() - DAY_MS)
    .first<{ count: number }>();
  const salt = env.RATE_LIMIT_SALT ?? "holocard-local";
  if (
    (refused?.count ?? 0) >= REFUSED_DAILY_LIMIT ||
    !(await consumeLimit(env, await sha256(`${salt}:image:${wallet}`), WALLET_DAILY_LIMIT)) ||
    !(await consumeLimit(env, await sha256(`${salt}:image:${clientAddress(request)}`), ADDRESS_DAILY_LIMIT))
  ) {
    await track(env, "limit_hit", { dims: { limit: "image" } });
    throw new HttpError(429, "Foram muitos pedidos hoje. Seus créditos continuam guardados. Tente de novo amanhã.");
  }

  // One statement, so two requests at once can never spend the same credit. The oldest pack goes first.
  const now = Date.now();
  const reserved = await env.DB.prepare(
    `INSERT OR IGNORE INTO ai_images (id, order_id, prompt, status, created_at, updated_at)
     SELECT ?1, orders.id, ?2, 'pending', ?3, ?3 FROM orders
     WHERE card_id = ?4 AND status = 'paid'
       AND credits > (SELECT COUNT(*) FROM ai_images WHERE order_id = orders.id AND status != 'failed')
       AND NOT EXISTS (
         SELECT 1 FROM ai_images JOIN orders AS mine ON mine.id = ai_images.order_id
         WHERE mine.card_id = ?4 AND ai_images.status IN ('pending', 'running')
       )
     ORDER BY paid_at LIMIT 1`,
  )
    .bind(id, prompt, now, wallet)
    .run();
  if (reserved.meta.changes !== 1) {
    throw new HttpError(409, "Já tem uma imagem sendo feita, ou seus créditos acabaram. Confira e tente de novo.");
  }
  try {
    await env.IMAGE_JOBS.create({ id, params: { id } });
  } catch (error) {
    console.error(JSON.stringify({ event: "image_job_not_started", id, error: String(error) }));
    await failImage(env, id, "failed");
    throw new HttpError(503, "Não conseguimos começar agora. Seu crédito continua guardado. Tente de novo em um minuto.");
  }
  return walletState(env, wallet);
}

/** Only the wallet that made a picture can open it. */
export async function readImage(env: Env, request: Request, id: string): Promise<R2ObjectBody> {
  const wallet = await requireWallet(env, request);
  const mine = await env.DB.prepare(
    `SELECT 1 FROM ai_images JOIN orders ON orders.id = ai_images.order_id
     WHERE ai_images.id = ? AND orders.card_id = ? AND ai_images.status = 'done' AND prompt IS NOT NULL`,
  )
    .bind(id, wallet)
    .first();
  const file = mine && (await env.CARDS.get(fileKey(id)));
  if (!file) throw new HttpError(404, "Essa imagem não existe mais.");
  return file;
}

/** The owner of a picture erases it before its time. The credit it used stays used. */
export async function eraseImage(env: Env, request: Request, id: string) {
  const wallet = await requireWallet(env, request);
  const mine = await env.DB.prepare(
    `SELECT 1 FROM ai_images JOIN orders ON orders.id = ai_images.order_id
     WHERE ai_images.id = ? AND orders.card_id = ? AND ai_images.status NOT IN ('pending', 'running')`,
  )
    .bind(id, wallet)
    .first();
  if (!mine) throw new HttpError(404, "Essa imagem não existe mais.");
  await env.CARDS.delete(fileKey(id));
  await env.DB.prepare("UPDATE ai_images SET prompt = NULL WHERE id = ?").bind(id).run();
  return walletState(env, wallet);
}

/**
 * A request dies about 30 seconds after the phone leaves, and a picture can take longer.
 * A workflow has its own life, so a picture we paid for is always saved.
 */
export class ImageJob extends WorkflowEntrypoint<Env, { id: string }> {
  async run(event: WorkflowEvent<{ id: string }>, step: WorkflowStep) {
    await step.do("draw", { retries: { limit: 0, delay: 0 }, timeout: "5 minutes" }, () =>
      drawImage(this.env, event.payload.id),
    );
  }
}

export async function drawImage(env: Env, id: string): Promise<void> {
  // If the job ever runs twice, the second one stops here, before the paid call.
  const job = await env.DB.prepare(
    "UPDATE ai_images SET status = 'running', updated_at = ? WHERE id = ? AND status = 'pending' RETURNING prompt",
  )
    .bind(Date.now(), id)
    .first<{ prompt: string }>();
  if (!job) return;

  let cost = 0;
  const draw = async (): Promise<Drawing | Failure> => {
    const refused = await check(env, { text: job.prompt }, 2);
    if (refused) return refused;
    if (!(await consumeLimit(env, DAILY_CAP, Number(env.DAILY_IMAGE_LIMIT)))) return "cap";
    const answer = await callModel(env, job.prompt);
    if (typeof answer === "string") return answer;
    cost = answer.cost;
    // It is already paid for: insist a little more before giving up on it.
    return (await check(env, answer, 3)) ?? answer;
  };
  try {
    const result = await draw();
    if (typeof result === "string") return await failImage(env, id, result, cost);
    const save = () =>
      env.CARDS.put(fileKey(id), result.image, { httpMetadata: { contentType: result.imageType } });
    await save().catch(save);
  } catch (error) {
    console.error(JSON.stringify({ event: "image_failed", id, error: String(error) }));
    return failImage(env, id, "failed", cost);
  }
  const done = await env.DB.prepare(
    "UPDATE ai_images SET status = 'done', updated_at = ? WHERE id = ? AND status = 'running'",
  )
    .bind(Date.now(), id)
    .run();
  // Too late: the credit already went back.
  if (done.meta.changes !== 1) return env.CARDS.delete(fileKey(id));
  await track(env, "image_made", { dims: { cost } });
}

/** Null when approved. The check sometimes hangs, and the next try usually answers at once. */
async function check(
  env: Env,
  { text, image, imageType }: { text?: string } & Partial<Drawing>,
  tries: number,
): Promise<Failure | null> {
  for (let attempt = 0; attempt < tries; attempt++) {
    const verdict = await moderate(env, { text, image, imageType, aiImage: true }, CHECKS_SHARE);
    if (verdict === "approved") return null;
    if (verdict === "capped") return "cap";
    if (typeof verdict === "object") return text ? "text" : "image";
  }
  await track(env, "moderation_unavailable", { dims: { stage: "image" } });
  return "check";
}

/**
 * A failed picture does not count against its order, which is how the credit comes back.
 * A refused picture was drawn and paid for, so that only happens a few times in each pack.
 */
async function failImage(env: Env, id: string, reason: Failure, cost = 0): Promise<void> {
  // Before the row changes, so only the first refusal tells the owner.
  const alert = env.DB.prepare(
    `INSERT INTO messages (id, room, author, content, created_at) SELECT ?, ?, 'site', ?, ?
     WHERE COALESCE((${LAST_ACCOUNT_ANSWER}), '') != 'account'`,
  ).bind(
    crypto.randomUUID(),
    PAYMENTS_ROOM,
    "A venda de imagens por IA parou: a OpenRouter recusou a chave, o limite dela, o saldo ou o modelo. Os créditos já pagos continuam guardados.\nConfira os quatro. Depois, use resume_image_sales para voltar a vender.",
    Date.now(),
  );
  const fail = env.DB.prepare(
    `UPDATE ai_images SET error = ?1, updated_at = ?2, status = CASE
       WHEN ?1 = 'image' AND (
         SELECT COUNT(*) FROM ai_images AS other WHERE other.order_id = ai_images.order_id AND other.error = 'image'
       ) >= ?3 THEN 'spent' ELSE 'failed' END
     WHERE id = ?4 AND status IN ('pending', 'running')`,
  )
    .bind(reason, Date.now(), IMAGE_REFUSALS, id);
  await env.DB.batch(reason === "account" ? [alert, fail] : [fail]);
  await track(env, "image_failed", { dims: { reason, cost } });
}

const housePrompt = (request: string) => `Make one square picture for the front of a greeting card.

What the person asked for, in Brazilian Portuguese: ${JSON.stringify(request)}

Follow the style they asked for. If they did not ask for one, make it warm, colorful and cheerful.
One clear main subject, whole and centered, easy to recognize at a small size, on a simple background with some free space at every edge.
No text, letters, numbers, logos, watermarks, borders or frames. No real identifiable people, no known characters, no brands.`;

interface Drawing {
  image: ArrayBuffer;
  imageType: string;
}

/** Looks at the bytes. The browser turns any of these into a JPEG before it goes on a card. */
function imageTypeOf(image: ArrayBuffer): string | null {
  const start = Buffer.from(image).toString("latin1", 0, 12);
  if (start.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (start.startsWith("\x89PNG\r\n")) return "image/png";
  return /^RIFF[^]{4}WEBP$/.test(start) ? "image/webp" : null;
}

interface ProviderAnswer {
  data?: Array<{ b64_json?: string }>;
  usage?: { cost?: number };
  error?: { code?: number; metadata?: Record<string, unknown> };
}

/** Whose problem it is: this request, our account, or a bad moment. See OpenRouter's "Errors and Debugging". */
function whyRefused(code: number, retryAfter: string | null, { error }: ProviderAnswer): "text" | "account" | "down" {
  const about = error?.metadata ?? {};
  const flagged = ["reasons", "flagged_input", "patterns"].some((field) => field in about);
  if (flagged || ["content_policy_violation", "refusal"].includes(String(about.error_type))) return "text";
  if (code === 401 || code === 404) return "account";
  // Too many pictures at once for a small balance, which passes by itself.
  if (code === 402) return retryAfter || about.limit_source === "openrouter_in_flight_budget" ? "down" : "account";
  // A spent limit says so. Any other 403 may be about one request, so it takes a few in a row.
  return code === 403 && about.limit_source ? "account" : "down";
}

async function callModel(
  env: Env,
  prompt: string,
): Promise<(Drawing & { cost: number }) | "text" | "down" | "account"> {
  let response: Response;
  let body: string;
  try {
    response = await fetch(API, {
      method: "POST",
      headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: env.IMAGE_MODEL,
        prompt: housePrompt(prompt),
        resolution: "1K",
        aspect_ratio: "1:1",
        provider: { data_collection: "deny", zdr: true },
      }),
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    body = await response.text();
  } catch (error) {
    console.error(JSON.stringify({ event: "image_provider_silent", error: String(error) }));
    return "down";
  }
  let answer: ProviderAnswer = {};
  try {
    answer = JSON.parse(body) ?? {};
  } catch {} // an error page
  // A failure after the model started comes inside a 200.
  if (!response.ok || answer.error) {
    const code = response.ok ? Number(answer.error?.code) : response.status;
    const reason = whyRefused(code, response.headers.get("retry-after"), answer);
    console.error(JSON.stringify({ event: "image_provider_refused", status: code, reason }));
    return reason;
  }
  const image = new Uint8Array(Buffer.from(answer.data?.[0]?.b64_json ?? "", "base64")).buffer;
  const imageType = imageTypeOf(image);
  if (!imageType) throw new Error("the provider did not send a picture");
  return { image, imageType, cost: Number(answer.usage?.cost) || 0 };
}

/** Daily. What was put on a card is a copy that belongs to the card, so it stays. */
export async function eraseOldImages(env: Env): Promise<void> {
  const { results } = await env.DB.prepare(
    "SELECT id FROM ai_images WHERE created_at < ? AND prompt IS NOT NULL ORDER BY created_at LIMIT 1000",
  )
    .bind(Date.now() - IMAGE_DAYS * DAY_MS)
    .all<{ id: string }>();
  if (results.length === 0) return;
  const ids = results.map(({ id }) => id);
  await env.CARDS.delete(ids.map(fileKey));
  await env.DB.prepare("UPDATE ai_images SET prompt = NULL WHERE id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .run();
}
