// Cartão híbrido: one photo and one phrase become a card with generated art around the
// person's own photo. The art is made BEFORE any payment, and only the owner's device sees the
// front until a Pix of R$ 2,99 unlocks the link for everyone. Off unless HYBRID is "on".
import {
  HYBRID_MESSAGE_MAX,
  HYBRID_OCCASIONS,
  HYBRID_PRICE_CENTS,
  HYBRID_UNPAID_DAYS,
  type HybridFileUrls,
  type HybridLayout,
  type HybridOccasion,
  type HybridView,
  renderHybridDocument,
} from "@/core/hibrido";
import { CardManifestSchema, type PublicCard } from "@/core/types";
import { moderate } from "./ai";
import { sha256 } from "./auth";
import { type CardRow, createCard, deleteCard, getCardRowById, getCardRowBySlug, HttpError, republishCard, requireEditableCard } from "./cards";
import { type HybridRefusal, makeArt, REFUSAL_MESSAGES, ratioOf } from "./hibrido-arte";
import { clientAddress, consumeLimit } from "./limits";
import { pixEnabled } from "./pix";
import { jpegSize } from "./png";
import { track } from "./track";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Longer than a drawing can take (four calls of up to 150 s, two at a time, and the checks). */
const STALE_MS = 10 * 60_000;
const ADDRESS_DAILY_LIMIT = 4;
const DAILY_CAP = "global:hybrids";
const MAX_ATTEMPTS = 3;
const OWNER_COOKIE_DAYS = 30;

/** The files of a hybrid card in R2. "photo" is the card's own photo. */
export const HYBRID_FILES = {
  mask: "hy-mask.png",
  background: "hy-background",
  front: "hy-front.png",
  backgroundFoil: "hy-background-foil.png",
  frontFoil: "hy-front-foil.png",
} as const;
export type HybridFile = keyof typeof HYBRID_FILES;
export const hybridKeys = (id: string) => Object.values(HYBRID_FILES).map((name) => `cards/${id}/${name}`);

export function hybridEnabled(env: Env): boolean {
  return env.HYBRID === ("on" as string) && Boolean(env.OPENROUTER_API_KEY?.trim()) && pixEnabled(env);
}

interface HybridRow {
  card_id: string;
  status: "pending" | "running" | "done" | "failed";
  error: string | null;
  layout_json: string | null;
  attempts: number;
  updated_at: number;
}

export const isHybrid = (row: Pick<CardRow, "manifest_json">) =>
  (JSON.parse(row.manifest_json) as { template?: string }).template === "hibrido";

/** The row of the drawing, with a job that died given up on. Null before migration 0009. */
async function hybridRow(env: Env, id: string): Promise<HybridRow | null> {
  try {
    await env.DB.prepare(
      "UPDATE hybrids SET status = 'failed', error = 'failed', updated_at = ?1 WHERE card_id = ?2 AND status IN ('pending', 'running') AND updated_at < ?1 - ?3",
    )
      .bind(Date.now(), id, STALE_MS)
      .run();
    return await env.DB.prepare("SELECT * FROM hybrids WHERE card_id = ?").bind(id).first<HybridRow>();
  } catch (error) {
    if (String(error).includes("no such table")) return null;
    throw error;
  }
}

// ---- the owner's device -------------------------------------------------------------------

const cookieName = (id: string) => `hco_${id.replaceAll("-", "")}`;

/** The edit key in an HttpOnly cookie: the owner's browser opens the real link and sees the front. Never in a URL. */
export function ownerCookie(id: string, editToken: string, secure: boolean): string {
  return `${cookieName(id)}=${editToken}; Path=/; Max-Age=${OWNER_COOKIE_DAYS * 86400}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function cookieToken(request: Request, id: string): string | null {
  const name = `${cookieName(id)}=`;
  const part = (request.headers.get("cookie") ?? "").split(/;\s*/).find((item) => item.startsWith(name));
  return part ? part.slice(name.length) : null;
}

/** True when this request comes from the device that made the card (cookie) or holds its key (header). */
export async function isOwner(env: Env, request: Request, id: string): Promise<boolean> {
  for (const token of [request.headers.get("x-edit-token"), cookieToken(request, id)]) {
    if (!token) continue;
    try {
      await requireEditableCard(env, id, token);
      return true;
    } catch {}
  }
  return false;
}

/** Any owner cookie at all: such a request skips the edge cache, which only holds the public page. */
export const mayBeOwner = (request: Request) => /(?:^|;\s*)hco_[0-9a-f]{32}=/.test(request.headers.get("cookie") ?? "");

// ---- creation -----------------------------------------------------------------------------

export async function createHybrid(env: Env, request: Request, form: FormData, origin: string) {
  if (!hybridEnabled(env)) throw new HttpError(404, "O cartão com IA não está disponível.");
  const photo = form.get("photo");
  const text = (name: string) => String(form.get(name) ?? "").replaceAll("\r\n", "\n").trim();
  const message = text("message");
  const signature = text("signature");
  const occasion = text("occasion") as HybridOccasion;
  if (!(photo instanceof File)) throw new HttpError(400, "Escolha uma foto.");
  if (!message || message.length > HYBRID_MESSAGE_MAX) throw new HttpError(400, `Escreva uma frase de até ${HYBRID_MESSAGE_MAX} letras.`);
  if (signature.length > 60) throw new HttpError(400, "A assinatura deve ter no máximo 60 letras.");
  if (!(occasion in HYBRID_OCCASIONS)) throw new HttpError(400, "Escolha a ocasião.");
  if (form.get("consent") !== "yes") {
    throw new HttpError(400, "Confirme que você tem 18 anos ou mais e que a foto é sua ou de quem deixou você usar.");
  }
  if (photo.size > 8 * 1024 * 1024) throw new HttpError(413, "A foto deve ter no máximo 8 MB.");
  const bytes = new Uint8Array(await photo.arrayBuffer());
  const size = jpegSize(bytes);
  // The site crops the photo to a shape the image model draws, so the matte lands on the same pixels.
  if (!size || !ratioOf(size.width, size.height) || Math.min(size.width, size.height) < 240) {
    throw new HttpError(400, "Não conseguimos ler essa foto. Escolha outra, em JPG.");
  }

  // Every drawing costs us about US$ 0.17 before anyone pays: three limits before any of it.
  const address = clientAddress(request);
  const { success } = await env.HYBRID_LIMITER.limit({ key: address });
  const salt = env.RATE_LIMIT_SALT ?? "holocard-local";
  if (!success || !(await consumeLimit(env, await sha256(`${salt}:hybrid:${address}`), ADDRESS_DAILY_LIMIT))) {
    await track(env, "limit_hit", { dims: { limit: "hybrid" } });
    throw new HttpError(429, `Você já fez ${ADDRESS_DAILY_LIMIT} cartões com IA hoje. Volte amanhã.`);
  }
  if (!(await consumeLimit(env, DAILY_CAP, Number(env.DAILY_HYBRID_LIMIT)))) {
    await track(env, "limit_hit", { dims: { limit: "hybrid_daily" } });
    throw new HttpError(503, "Chegamos ao limite de cartões com IA de hoje. Volte amanhã.");
  }

  const label = HYBRID_OCCASIONS[occasion];
  const manifest = CardManifestSchema.parse({ template: "hibrido", title: label, occasion: label, message, signature });
  // The usual creation: checks the photo and the words, stores the photo, publishes the locked page.
  const card = await createCard(env, {
    prompt: message,
    consent: true,
    photo: bytes.buffer as ArrayBuffer,
    origin,
    manifest,
    from: "hibrido",
    theme: undefined,
  });
  const now = Date.now();
  await env.DB.prepare("INSERT INTO hybrids (card_id, status, created_at, updated_at) VALUES (?, 'pending', ?, ?)")
    .bind(card.id, now, now)
    .run();
  await startJob(env, card.id, 1);
  return card;
}

async function startJob(env: Env, id: string, attempt: number) {
  try {
    await env.HYBRID_JOBS.create({ id: `${id}-${attempt}`, params: { id } });
  } catch (error) {
    console.error(JSON.stringify({ event: "hybrid_job_not_started", id, error: String(error) }));
    await env.DB.prepare("UPDATE hybrids SET status = 'failed', error = 'failed', updated_at = ? WHERE card_id = ?").bind(Date.now(), id).run();
  }
}

const FAILURE_MESSAGES: Record<string, string> = {
  ...REFUSAL_MESSAGES,
  image: "A arte saiu com algo que não podemos publicar. Tente de novo.",
  check: "Não conseguimos conferir a arte agora. Tente de novo em alguns minutos.",
  down: "A IA está fora do ar agora. Tente de novo em alguns minutos.",
  account: "A IA está fora do ar agora. Tente de novo mais tarde.",
  text: "A IA recusou esta foto ou esta frase. Tente outra.",
  failed: "Não conseguimos montar o cartão desta vez. Tente de novo.",
};

/** What the owner's screen shows while it waits, and after. */
export async function hybridStatus(env: Env, request: Request, id: string) {
  if (!(await isOwner(env, request, id))) throw new HttpError(401, "Este cartão não é deste aparelho.");
  const row = await getCardRowById(env, id);
  const hybrid = await hybridRow(env, id);
  if (!row || !hybrid) throw new HttpError(404, "Cartão não encontrado.");
  // "text": the provider refused this photo or phrase, and would again.
  const refusal = hybrid.error && (hybrid.error in REFUSAL_MESSAGES || hybrid.error === "text");
  return {
    status: hybrid.status,
    paid: Boolean(row.paid),
    priceCents: HYBRID_PRICE_CENTS,
    ...(hybrid.status === "failed" && {
      error: FAILURE_MESSAGES[hybrid.error ?? "failed"] ?? FAILURE_MESSAGES.failed,
      // A refused photo needs another photo; our failures can be tried again.
      canRetry: !refusal && hybrid.attempts < MAX_ATTEMPTS,
    }),
  };
}

/** A drawing that failed on our side, once more. Counts against the same daily limits. */
export async function retryHybrid(env: Env, request: Request, id: string) {
  const status = await hybridStatus(env, request, id);
  if (!status.canRetry) throw new HttpError(409, "Este cartão não pode ser refeito. Faça um novo com outra foto.");
  const salt = env.RATE_LIMIT_SALT ?? "holocard-local";
  if (
    !(await consumeLimit(env, await sha256(`${salt}:hybrid:${clientAddress(request)}`), ADDRESS_DAILY_LIMIT)) ||
    !(await consumeLimit(env, DAILY_CAP, Number(env.DAILY_HYBRID_LIMIT)))
  ) {
    throw new HttpError(429, "Chegamos ao limite de hoje. Tente de novo amanhã.");
  }
  const claim = await env.DB.prepare(
    "UPDATE hybrids SET status = 'pending', error = NULL, attempts = attempts + 1, updated_at = ? WHERE card_id = ? AND status = 'failed' RETURNING attempts",
  )
    .bind(Date.now(), id)
    .first<{ attempts: number }>();
  if (!claim) throw new HttpError(409, "O cartão já está sendo feito.");
  await startJob(env, id, claim.attempts);
  return hybridStatus(env, request, id);
}

// ---- the drawing --------------------------------------------------------------------------

export async function drawHybrid(env: Env, id: string, origin: string = env.PUBLIC_ORIGIN): Promise<void> {
  // Claimed before the paid calls, so a second run stops here.
  const claimed = await env.DB.prepare(
    "UPDATE hybrids SET status = 'running', updated_at = ? WHERE card_id = ? AND status = 'pending' RETURNING card_id",
  )
    .bind(Date.now(), id)
    .first();
  if (!claimed) return;
  const fail = async (reason: string, cost = 0) => {
    await env.DB.prepare("UPDATE hybrids SET status = 'failed', error = ?, cost = cost + ?, updated_at = ? WHERE card_id = ?")
      .bind(reason, cost, Date.now(), id)
      .run();
    await track(env, "hybrid_failed", { dims: { reason, cost } });
  };
  const row = await getCardRowById(env, id);
  const photo = row && (await env.CARDS.get(row.photo_key));
  if (!row || !photo) return fail("failed");
  const manifest = CardManifestSchema.parse(JSON.parse(row.manifest_json));
  const occasion = (Object.entries(HYBRID_OCCASIONS).find(([, label]) => label === manifest.occasion)?.[0] ?? "amizade") as HybridOccasion;
  const result = await makeArt(new Uint8Array(await new Response(photo.body).arrayBuffer()), { message: manifest.message, occasion }, {
    apiKey: env.OPENROUTER_API_KEY ?? "",
    imageModel: env.IMAGE_MODEL,
    readModel: env.HYBRID_READ_MODEL,
    seed: id,
    baseUrl: env.OPENROUTER_BASE_URL,
  });
  if (!result.ok) return fail(result.reason, result.cost);
  // The art is ours, but it goes public: the same check as the AI pictures, on both drawings.
  for (const [image, imageType] of [
    [result.files.background, result.files.backgroundType],
    [result.files.front, "image/png"],
  ] as const) {
    const verdict = await moderate(env, { image: image.slice().buffer as ArrayBuffer, imageType, aiImage: true });
    if (verdict !== "approved") return fail(typeof verdict === "object" ? "image" : "check", result.cost);
  }
  const put = (file: HybridFile, bytes: Uint8Array, contentType: string) =>
    env.CARDS.put(`cards/${id}/${HYBRID_FILES[file]}`, bytes, {
      httpMetadata: { contentType },
      customMetadata: { cardId: id, kind: `hybrid-${file}` },
    });
  try {
    await Promise.all([
      put("mask", result.files.mask, "image/png"),
      put("background", result.files.background, result.files.backgroundType),
      put("front", result.files.front, "image/png"),
      put("backgroundFoil", result.files.backgroundFoil, "image/png"),
      put("frontFoil", result.files.frontFoil, "image/png"),
    ]);
  } catch (error) {
    console.error(JSON.stringify({ event: "hybrid_store_failed", id, error: String(error) }));
    return fail("failed", result.cost);
  }
  const done = await env.DB.prepare(
    "UPDATE hybrids SET status = 'done', error = NULL, layout_json = ?, cost = cost + ?, updated_at = ? WHERE card_id = ? AND status = 'running'",
  )
    .bind(JSON.stringify(result.layout), result.cost, Date.now(), id)
    .run();
  if (done.meta.changes !== 1) {
    // Given up on meanwhile, or the card was deleted: then its art must not outlive it.
    if (!(await getCardRowById(env, id))) await env.CARDS.delete(hybridKeys(id));
    return;
  }
  await republishCard(env, id, origin);
  await track(env, "unlock_generated", { value: result.cost, dims: { cost: result.cost } });
}

// ---- the pages ----------------------------------------------------------------------------

function fileUrls(origin: string, id: string, version: number): HybridFileUrls {
  const url = (kind: string) => `${origin}/media/${id}/${kind}?v=${version}`;
  return {
    photo: url("photo"),
    mask: url("mask"),
    background: url("background"),
    front: url("front"),
    backgroundFoil: url("backgroundFoil"),
    frontFoil: url("frontFoil"),
  };
}

const LOCKED_SOCIAL = "/hibrido-trancado.jpg";

/** The page: the whole card once paid, the owner's card with the price, or the locked back. */
export async function hybridHtml(env: Env, row: CardRow, card: PublicCard, origin: string, owner: boolean): Promise<string> {
  const hybrid = await hybridRow(env, row.id);
  const layout = hybrid?.status === "done" && hybrid.layout_json ? (JSON.parse(hybrid.layout_json) as HybridLayout) : null;
  const files = fileUrls(origin, row.id, hybrid?.updated_at ?? 0);
  let view: HybridView;
  if (layout && row.paid) view = { kind: "open", files, layout };
  else if (layout && owner) view = { kind: "owner", files, layout, payUrl: `${origin}/hibrido?cartao=${row.id}` };
  else view = { kind: owner && hybrid?.status !== "failed" ? "making" : "locked", owner } as HybridView;
  return renderHybridDocument(card.manifest, view, {
    canonicalUrl: card.url,
    socialImageUrl: row.paid && row.social_key ? card.socialImageUrl : `${origin}${LOCKED_SOCIAL}`,
    productUrl: origin,
    actions: { createUrl: `${origin}/hibrido?de=cartao`, reportUrl: `${origin}/denunciar/${row.id}` },
  });
}

/** For /:slug: the owner of an unpaid card gets the whole card, fresh and never cached. Null for everyone else. */
export async function ownerPage(env: Env, request: Request, slug: string, origin: string, card: (row: CardRow) => PublicCard): Promise<Response | null> {
  if (!mayBeOwner(request)) return null;
  const row = await getCardRowBySlug(env, slug);
  if (!row || row.paid || !isHybrid(row) || !(await isOwner(env, request, row.id))) return null;
  return new Response(await hybridHtml(env, row, card(row), origin, true), {
    headers: {
      "content-type": "text/html; charset=UTF-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * Whether a file of this card can go to this request. Before payment, only to the owner: the
 * photo, the art and the social preview never reach anyone else. Returns the cache header to use.
 */
export async function mediaAccess(env: Env, request: Request, row: CardRow): Promise<string | null> {
  if (!isHybrid(row)) return "public, max-age=31536000, immutable";
  if (row.paid) return "public, max-age=86400";
  return (await isOwner(env, request, row.id)) ? "private, no-store" : null;
}

/** Daily: a card nobody paid for in HYBRID_UNPAID_DAYS is erased, with its photo and its art. */
export async function eraseUnpaidHybrids(env: Env, origin: string): Promise<void> {
  let rows: Array<{ card_id: string }>;
  try {
    ({ results: rows } = await env.DB.prepare(
      `SELECT card_id FROM hybrids WHERE created_at < ?1 AND NOT EXISTS (
         SELECT 1 FROM orders WHERE orders.card_id = hybrids.card_id
           AND (orders.status = 'paid' OR (orders.status = 'pending' AND orders.expires_at > ?2)) -- a Pix on screen may still be paid
       ) ORDER BY created_at LIMIT 200`,
    )
      .bind(Date.now() - HYBRID_UNPAID_DAYS * DAY_MS, Date.now())
      .all<{ card_id: string }>());
  } catch (error) {
    if (String(error).includes("no such table")) return;
    throw error;
  }
  for (const { card_id } of rows) {
    await deleteCard(env, { id: card_id, origin, ownerOverride: true }).catch(async (error) => {
      if (!(error instanceof HttpError && error.status === 404)) throw error;
      await env.DB.prepare("DELETE FROM hybrids WHERE card_id = ?").bind(card_id).run(); // the card was already gone
    });
  }
  if (rows.length) await track(env, "hybrid_expired", { value: rows.length });
}

export type { HybridRefusal };
