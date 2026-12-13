// WhatsApp through Tyxter, used only as the channel: number, webhook and sending.
// The phone number is never stored or logged: D1 keeps a keyed hash of it.
// The caption is never logged and is not kept while waiting for the confirmation. Once
// there is a card it is stored like any request from the site, in card_revisions, until
// the card is deleted.
import { createHmac } from "node:crypto";
import { z } from "zod";
import { withDeadline } from "./ai";
import { randomToken, timingSafeEqual } from "./auth";
import { createCard, deleteCard, HttpError } from "./cards";
import { consumeLimit, refundLimit } from "./limits";
import { readBounded } from "./mcp";
import { track } from "./track";

const TYXTER = "https://api.tyxter.com";
const DAY_MS = 24 * 60 * 60 * 1000;
const PENDING_MS = 60 * 60 * 1000;
// Longer than a creation can last: Workers stops the background work at 30 seconds.
const TAKEN_MS = 60 * 1000;
const BURST_MS = 30 * 1000;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const REPLIES_PER_SENDER = 20;
const HELP_PER_SENDER = 3;
const TAP = "publicar:";
// Tyxter opts the sender out on these and refuses any answer.
export const OPT_OUT = ["cancel", "cancelar", "parar", "sair", "stop", "unsubscribe"];

/** Never tell people to write one of the OPT_OUT words: Tyxter would stop all replies to them. */
export const TEXTS = {
  help: "Oi! Eu faço cartões holográficos. Mande uma foto com a mensagem na legenda, tudo junto. Para apagar seu último cartão, responda APAGAR.",
  confirm:
    "Recebi sua foto e sua mensagem. O cartão vai ficar em um link aberto: quem tiver o link vê a foto e o texto. Depois de pronto, para apagar, responda APAGAR.\n\nAo tocar no botão, você confirma: “Sou maior de 18 e posso publicar”. O botão vale por 1 hora.",
  // WhatsApp allows 20 characters here, so the full sentence is in the message.
  button: "Confirmo e publico",
  caption: "Faltou a mensagem do cartão. Mande a foto de novo com um texto de 8 a 800 letras na legenda.",
  format: "Só consigo usar foto em JPG. Mande como foto, não como arquivo, figurinha ou vídeo, com a mensagem na legenda.",
  photo: "Não consegui receber essa foto. Mande de novo, com a mensagem na legenda.",
  used: "Esse botão já foi usado ou venceu. Se o link do cartão não chegar, mande a foto de novo com a mensagem na legenda.",
  failed: "Não consegui fazer seu cartão agora. Nada foi publicado. Daqui a pouco, mande a foto de novo com a mensagem na legenda.",
  deleted: "Pronto, apaguei seu último cartão. O link pode abrir por mais 5 minutos e depois para de funcionar.",
  dropped: "Pronto, descartei a foto que estava esperando. Ela não foi publicada. Seus cartões prontos continuam no ar: para apagar o último, responda APAGAR de novo.",
  nothing: "Não achei nenhum cartão seu para apagar.",
  notDeleted: "Não consegui apagar agora. Responda APAGAR de novo daqui a pouco.",
  limit: (max: string) => `Você chegou ao limite de ${max} cartões por dia. Amanhã dá para fazer mais.`,
  noPhone: (site: string) => `Seu WhatsApp não mostra seu número, e sem ele eu não consigo fazer o cartão por aqui. Faça pelo site: ${site}`,
  ready: (url: string) => `Seu cartão está pronto: ${url}\n\nQuem tiver o link pode ver. Para apagar, responda APAGAR.`,
};

const MediaSchema = z.object({
  asset_id: z.string().min(1),
  kind: z.string(),
  mime_type: z.string(),
  status: z.string(),
  caption: z.string().nullish(),
});

const InboundSchema = z.object({
  type: z.literal("message.received"),
  created_at: z.string(),
  occurred_at: z.string().nullish(),
  data: z.object({
    message_id: z.string().min(1).max(200),
    channel: z.literal("whatsapp"),
    sender: z.object({ id: z.string(), whatsapp_user_id: z.string().nullish() }),
    recipient: z.object({ type: z.literal("whatsapp_phone_number"), id: z.string().min(1) }),
    // Absent when the sender already deleted the message.
    content: z.object({
      type: z.string(),
      text: z.object({ body: z.string() }).nullish(),
      media: MediaSchema.nullish().catch(null),
      interactive: z.object({ button_reply: z.object({ id: z.string() }).nullish() }).nullish(),
    }),
  }),
});
type Message = z.infer<typeof InboundSchema>["data"];

/** The message with the link never arrived. Tyxter returns the metadata sent with it. */
const FailedSchema = z.object({
  type: z.literal("message.failed"),
  data: z.object({ metadata: z.object({ card_id: z.string() }) }),
});

type Limit = [name: string, key: string, max: number];

interface Outcome {
  /** Absent when APAGAR already answered for this photo. */
  text?: string;
  /** Asks for the confirmation tap of this pending photo. */
  confirm?: string;
  cardId?: string;
  assetId?: string;
}

const hmac = (secret: string, value: string) => createHmac("sha256", secret).update(value).digest("hex");

const log = (event: string, detail: Record<string, unknown>) => console.error(JSON.stringify({ event, ...detail }));

const step = (env: Env, name: string) => track(env, "whatsapp", { dims: { step: name } });

/** Null when the channel is not configured: the route then does not exist. */
export async function receiveWhatsApp(
  request: Request,
  env: Env,
  origin: string,
  waitUntil: (work: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!env.TYXTER_API_KEY || !env.TYXTER_WEBHOOK_SECRET || !env.WHATSAPP_HASH_SECRET) return null;

  const timestamp = request.headers.get("tyxter-webhook-timestamp") ?? "";
  const signature = request.headers.get("tyxter-webhook-signature") ?? "";
  const fresh = /^\d+$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;
  if (!fresh || !signature) return new Response(null, { status: 401 });
  const body = await request.text();
  if (!timingSafeEqual(signature, hmac(env.TYXTER_WEBHOOK_SECRET, `${timestamp}.${body}`))) {
    return new Response(null, { status: 401 });
  }

  // Signed but not for us (a test, a receipt): accept it, or Tyxter keeps retrying.
  const ok = new Response(null, { status: 200 });
  const json = parseJson(body);
  const failed = FailedSchema.safeParse(json).data;
  if (failed) {
    await dropUndelivered(env, failed.data.metadata.card_id, origin);
    return ok;
  }
  const event = InboundSchema.safeParse(json).data;
  // WhatsApp refuses free replies after 24 hours, and the ids below are kept for two days.
  if (!event || Date.now() - Date.parse(event.occurred_at ?? event.created_at) > DAY_MS) return ok;

  const { content, sender, message_id } = event.data;
  const address = sender.id || sender.whatsapp_user_id;
  if (!address) return ok;
  const text = content.text?.body.trim().toLowerCase() ?? "";
  if (OPT_OUT.includes(text)) {
    await step(env, "opt_out");
    return ok;
  }
  const who = hmac(env.WHATSAPP_HASH_SECRET, address);
  const tapped = content.interactive?.button_reply?.id;
  const incoming: Incoming = {
    who,
    message: event.data,
    erase: /^\P{L}*apagar\P{L}*$/u.test(text),
    pendingId: tapped?.startsWith(TAP) ? tapped.slice(TAP.length) : null,
    problem: content.type === "media" ? photoProblem(event.data, origin) : null,
  };
  const help = !incoming.pendingId && !incoming.erase && content.type !== "media";

  // An album arrives as one message per photo: explain once, and not at all when one has a caption.
  const reason = incoming.problem?.[0] ?? "no_caption";
  const slot = Math.floor(Date.now() / BURST_MS);
  const burst: Limit[] = [slot, slot + 1].map((part) => ["", `wa:burst:${reason}:${who}:${part}`, 1]);
  const limits: Limit[] = [
    ...(incoming.problem ? burst : []),
    help
      ? ["whatsapp_help", `wa:help:${who}`, HELP_PER_SENDER]
      : ["whatsapp_sender", `wa:reply:${who}`, REPLIES_PER_SENDER],
    ["whatsapp_total", "wa:total", Number(env.WHATSAPP_DAILY_REPLIES)],
  ];
  // The reply is counted before the message is claimed. If the database fails up to the claim,
  // the 500 makes Tyxter deliver again; after it, there is always a reply to give.
  const mayReply = await consumeAll(env, limits);
  let isNew: boolean;
  try {
    const claimed = await env.DB.prepare(
      "INSERT OR IGNORE INTO whatsapp_messages (message_id, created_at) VALUES (?, ?)",
    )
      .bind(message_id, Date.now())
      .run();
    isNew = claimed.meta.changes === 1;
  } catch (error) {
    if (mayReply) await refundAll(env, limits).catch(() => undefined);
    throw error;
  }
  if (!isNew) {
    if (mayReply) await refundAll(env, limits);
    return ok;
  }
  if (content.type === "media" && !incoming.problem) {
    await consumeAll(env, burst).catch(() => undefined);
  }
  waitUntil(handle(env, incoming, mayReply, origin).catch((error) => logTyxter("handle", error)));
  return ok;
}

/** All or nothing: what was counted before a refusal or an error is given back. */
async function consumeAll(env: Env, limits: Limit[]): Promise<boolean> {
  const taken: Limit[] = [];
  try {
    for (const limit of limits) {
      const [name, key, max] = limit;
      if (!(await consumeLimit(env, key, max))) {
        await refundAll(env, taken);
        if (name) await track(env, "limit_hit", { dims: { limit: name } });
        return false;
      }
      taken.push(limit);
    }
    return true;
  } catch (error) {
    await refundAll(env, taken).catch(() => undefined);
    throw error;
  }
}

async function refundAll(env: Env, limits: Limit[]): Promise<void> {
  for (const [, key] of limits) await refundLimit(env, key);
}

const cardLimitKey = (who: string) => `wa:card:${who}`;

interface Incoming {
  who: string;
  message: Message;
  erase: boolean;
  pendingId: string | null;
  problem: [reason: string, text: string] | null;
}

async function handle(env: Env, incoming: Incoming, mayReply: boolean, origin: string): Promise<void> {
  const startedAt = Date.now();
  const { who, message } = incoming;
  // Deleting always works, even when there is no reply left to send today.
  const erased = incoming.erase ? await erase(env, who, origin) : null;
  if (!mayReply) return; // and without a reply to give, nothing is published

  let outcome: Outcome;
  try {
    if (erased) outcome = erased;
    else if (incoming.pendingId) outcome = await publish(env, who, incoming.pendingId, origin, startedAt);
    else if (incoming.problem) {
      await step(env, incoming.problem[0]);
      outcome = { text: incoming.problem[1] };
    } else if (message.content.type === "media") outcome = await askToConfirm(env, message, who);
    else {
      await step(env, "help");
      outcome = { text: TEXTS.help };
    }
  } catch (error) {
    logTyxter("answer", error);
    outcome = { text: TEXTS.failed };
  }

  const sent = outcome.text === undefined || (await send(env, message, outcome.text, outcome));
  if (outcome.cardId) {
    // Nobody has the link of a card whose reply was refused, so it does not stay public.
    if (!sent) await dropUndelivered(env, outcome.cardId, origin);
    else await step(env, "link_sent");
  }
  if (outcome.assetId) {
    await tyxter(env, "DELETE", `/v1/media/${encodeURIComponent(outcome.assetId)}`).catch((error) =>
      logTyxter("delete_media", error),
    );
  }
}

/** Deletes a card nobody received and gives the day's use back. Safe to repeat. */
async function dropUndelivered(env: Env, cardId: string, origin: string): Promise<void> {
  const owner = await env.DB.prepare("SELECT sender_hash FROM whatsapp_cards WHERE card_id = ?")
    .bind(cardId)
    .first<{ sender_hash: string }>();
  if (!owner) return;
  await deleteCard(env, { id: cardId, origin, ownerOverride: true });
  await refundLimit(env, cardLimitKey(owner.sender_hash));
  await step(env, "link_refused");
}

/** Why this photo cannot become a card, with what to tell the person. */
function photoProblem({ content: { media }, sender }: Message, origin: string): [string, string] | null {
  if (media?.kind !== "image" || media.mime_type !== "image/jpeg") return ["bad_format", TEXTS.format];
  if (media.status !== "consumed") return ["bad_photo", TEXTS.photo];
  if (!captionOf(media)) return ["no_caption", TEXTS.caption];
  // Tyxter does not send buttons to people whose number WhatsApp hides.
  if (!sender.id) return ["no_phone", TEXTS.noPhone(origin)];
  return null;
}

async function askToConfirm(env: Env, message: Message, who: string): Promise<Outcome> {
  const id = crypto.randomUUID();
  await env.DB.prepare(
    "INSERT INTO whatsapp_pending (id, sender_hash, message_id, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(id, who, message.message_id, Date.now() + PENDING_MS)
    .run();
  await step(env, "confirm_asked");
  return { text: TEXTS.confirm, confirm: id };
}

async function publish(
  env: Env,
  who: string,
  pendingId: string,
  origin: string,
  startedAt: number,
): Promise<Outcome> {
  // Taking the row is the lock: one tap, from the person who sent the photo. It stays until
  // the card exists, so APAGAR can still stop it.
  const pending = await env.DB.prepare(
    `UPDATE whatsapp_pending SET taken = 1, expires_at = ?
     WHERE id = ? AND sender_hash = ? AND expires_at > ? AND taken = 0 RETURNING message_id`,
  )
    .bind(Date.now() + TAKEN_MS, pendingId, who, Date.now())
    .first<{ message_id: string }>();
  if (!pending) {
    await step(env, "bad_tap");
    return { text: TEXTS.used };
  }
  await step(env, "confirmed");
  const limitKey = cardLimitKey(who);
  if (!(await consumeLimit(env, limitKey, Number(env.WHATSAPP_DAILY_CARDS)))) {
    await track(env, "limit_hit", { dims: { limit: "whatsapp_cards" } });
    return { text: TEXTS.limit(env.WHATSAPP_DAILY_CARDS) };
  }

  let assetId: string | undefined;
  try {
    // Read again instead of keeping the caption. Null when the person deleted the message.
    const source = await tyxter(env, "GET", `/v1/messages/${encodeURIComponent(pending.message_id)}`);
    const media = MediaSchema.safeParse((source as { media?: unknown } | null)?.media).data;
    const prompt = media && captionOf(media);
    if (!prompt) throw new HttpError(400, TEXTS.photo);
    assetId = media.asset_id;
    const photo = await downloadPhoto(env, assetId);
    const card = await createCard(hurried(env, startedAt), {
      prompt,
      // Nobody receives it: the card is managed from the conversation.
      password: randomToken(),
      consent: true,
      photo,
      origin,
      from: "whatsapp",
      // The owner is saved with the card, before the page exists, so APAGAR always finds it.
      // After an APAGAR the owner comes out NULL, which undoes the whole transaction.
      alongside: (cardId) => [
        env.DB.prepare(
          `INSERT INTO whatsapp_cards (card_id, sender_hash, created_at)
           VALUES (?, (SELECT sender_hash FROM whatsapp_pending WHERE id = ? AND expires_at > 0), ?)`,
        ).bind(cardId, pendingId, Date.now()),
        env.DB.prepare("DELETE FROM whatsapp_pending WHERE id = ?").bind(pendingId),
      ],
    });
    // APAGAR may have deleted it while the page was being written. In doubt, send the link.
    const kept = await env.DB.prepare("SELECT 1 FROM whatsapp_cards WHERE card_id = ?")
      .bind(card.id)
      .first()
      .catch(() => true);
    return kept ? { text: TEXTS.ready(card.url), cardId: card.id, assetId } : { assetId };
  } catch (error) {
    const left = await env.DB.prepare("DELETE FROM whatsapp_pending WHERE id = ? RETURNING expires_at")
      .bind(pendingId)
      .first<{ expires_at: number }>();
    if (left?.expires_at === 0) {
      await refundLimit(env, limitKey);
      return { assetId };
    }
    const refused = error instanceof HttpError;
    if (!refused) logTyxter("create", error);
    if (!refused || error.status >= 500) await refundLimit(env, limitKey);
    await step(env, refused && error.status < 500 ? "refused" : "failed");
    return { text: refused ? error.message : TEXTS.failed, assetId };
  }
}

/** A photo not published yet goes first, and then no card is touched. */
async function erase(env: Env, who: string, origin: string): Promise<Outcome> {
  try {
    const dropped = await env.DB.prepare(
      "UPDATE whatsapp_pending SET expires_at = 0 WHERE sender_hash = ? AND expires_at > ?",
    )
      .bind(who, Date.now())
      .run();
    if (dropped.meta.changes > 0) {
      await step(env, "dropped");
      return { text: TEXTS.dropped };
    }
    const latest = await env.DB.prepare(
      "SELECT card_id FROM whatsapp_cards WHERE sender_hash = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
    )
      .bind(who)
      .first<{ card_id: string }>();
    if (!latest) return { text: TEXTS.nothing };
    await deleteCard(env, { id: latest.card_id, origin, ownerOverride: true });
    await step(env, "deleted");
    return { text: TEXTS.deleted };
  } catch (error) {
    logTyxter("erase", error);
    return { text: TEXTS.notDeleted };
  }
}

/** Same size the site accepts. */
function captionOf(media: z.infer<typeof MediaSchema>): string | null {
  const caption = media.caption?.trim() ?? "";
  return caption.length >= 8 && caption.length <= 800 ? caption : null;
}

/**
 * Workers stops background work 30 seconds after the webhook is answered. The default
 * waits could pass that and leave the person without any reply.
 */
function hurried(env: Env, startedAt: number): Env {
  const run = (model: string, input: unknown) => {
    const left = Math.max(startedAt + 18_000 - Date.now(), 0);
    // A slow text falls back to the person's own words. The safety check gets what is left.
    return withDeadline(
      env.AI.run(model as never, input as never),
      model === env.MODERATION_MODEL ? left : Math.min(left, 9_000),
    );
  };
  return { ...env, AI: { run } as unknown as Ai };
}

class TyxterError extends Error {
  override name = "TyxterError";
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super(`Tyxter answered ${status}`);
  }
}

function logTyxter(action: string, error: unknown): void {
  const { status, code } = error instanceof TyxterError ? error : {};
  log("whatsapp_failed", { action, error: error instanceof Error ? error.name : "unknown", status, code });
}

async function tyxter(
  env: Env,
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  idempotencyKey?: string,
): Promise<unknown> {
  const response = await fetch(`${TYXTER}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.TYXTER_API_KEY}`,
      "content-type": "application/json",
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(4_000),
  });
  const answer = parseJson(await response.text());
  if (response.ok) return answer;
  const code = (answer as { error?: { code?: unknown } } | null)?.error?.code;
  throw new TyxterError(response.status, typeof code === "string" && /^\w{1,80}$/.test(code) ? code : undefined);
}

async function downloadPhoto(env: Env, assetId: string): Promise<ArrayBuffer> {
  const link = await tyxter(env, "GET", `/v1/media/${encodeURIComponent(assetId)}/download-url`);
  const url = new URL(String((link as { download_url?: unknown } | null)?.download_url));
  // The documented place for the bytes. The API key is not sent: the link is the permission.
  if (url.origin !== TYXTER || !url.pathname.startsWith("/v1/media/blobs/")) {
    throw new Error("Unexpected download address");
  }
  const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
  if (!response.ok || !response.body) throw new TyxterError(response.status);
  return readBounded(response.body, MAX_PHOTO_BYTES);
}

/**
 * False only when Tyxter refused the message. After a timeout it may still arrive.
 * One more try when the failure is not an answer about the message: the same key makes
 * Tyxter send it once.
 */
async function send(
  env: Env,
  { sender, recipient, message_id }: Message,
  text: string,
  { confirm, cardId }: Outcome,
): Promise<boolean> {
  const body = {
    channel: "whatsapp",
    sender: recipient,
    recipient: sender.id
      ? { type: "phone_e164", id: sender.id }
      : { type: "whatsapp_user_id", id: sender.whatsapp_user_id },
    // Comes back in message.failed.
    ...(cardId ? { metadata: { card_id: cardId } } : {}),
    message: confirm
      ? {
          type: "interactive",
          interactive: {
            type: "button",
            body: { text },
            action: { buttons: [{ type: "reply", reply: { id: TAP + confirm, title: TEXTS.button } }] },
          },
        }
      : { type: "text", text: { body: text, preview_url: true } },
  };
  const attempt = () => tyxter(env, "POST", "/v1/messages", body, `holocard-${message_id}`);
  try {
    await attempt().catch((error) => {
      if (error instanceof TyxterError && error.status < 500) throw error;
      return attempt();
    });
    return true;
  } catch (error) {
    logTyxter("send", error);
    // 409: the first try with this key is still being handled.
    return !(error instanceof TyxterError) || error.status === 409;
  }
}

/** Daily cleanup. Does nothing while the migration has not been applied. */
export async function purgeWhatsApp(env: Env): Promise<void> {
  const twoDaysAgo = Date.now() - 2 * DAY_MS;
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM whatsapp_messages WHERE created_at < ?").bind(twoDaysAgo),
      env.DB.prepare("DELETE FROM whatsapp_pending WHERE expires_at < ?").bind(Date.now()),
      env.DB.prepare(
        "DELETE FROM usage_limits WHERE identity_hash >= 'wa:' AND identity_hash < 'wa;' AND window_start < ?",
      ).bind(new Date(twoDaysAgo).toISOString().slice(0, 10)),
    ]);
  } catch (error) {
    logTyxter("purge", error);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
