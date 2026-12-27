// Pix through AbacatePay (API v2). An account may serve other products too, so
// every event is matched to an order of ours before anything happens.
import { HYBRID_PRICE_CENTS } from "@/core/hibrido";
import { type IMAGE_PACKS, PRICE_CENTS } from "@/core/types";
import { sha256, timingSafeEqual } from "./auth";
import { HttpError, republishCard, requireEditableCard, resolveOrigin } from "./cards";
import { clientAddress, consumeLimit } from "./limits";
import { track } from "./track";

const API = "https://api.abacatepay.com/v2";
const APP = "holocard";
const CHARGE_SECONDS = 1800;
const PROVIDER_TIMEOUT_MS = 15_000;
/** A charge about to expire is replaced instead of shown again. */
const REUSE_MARGIN_MS = 60_000;
/** Where a payment that needs the owner lands, next to the reports. */
export const PAYMENTS_ROOM = "pagamentos";

/** AbacatePay's public HMAC key: the same for every account and printed in their
 * docs (pages/notificacoes/seguranca). It proves the body is intact, not who sent it. */
const SIGNING_KEY =
  "t9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9";

interface OrderRow {
  id: string;
  /** The card. For a pack of AI pictures, the hash of the wallet. */
  card_id: string;
  charge_id: string | null;
  amount_cents: number;
  status: "pending" | "paid" | "expired" | "failed" | "refunded";
  br_code: string | null;
  qr: string | null;
  is_test: number;
  expires_at: number;
  /** Pictures in the pack. 0 for the extras of a card, undefined before migration 0008. */
  credits?: number;
}

/** All or nothing: without the webhook someone could pay and never get it, and
 * without the seller the terms would not say who sells or where to ask for a refund. */
export function pixEnabled(env: Env): boolean {
  return [
    env.ABACATEPAY_API_KEY,
    env.ABACATEPAY_WEBHOOK_SECRET,
    env.SELLER_NAME,
    env.SELLER_CNPJ,
    env.SELLER_CONTACT,
  ].every((value) => value?.trim());
}

/**
 * The paid AI pictures have their own switch: "on", "off", or "no-sales", where what was
 * already paid for keeps working and nothing new is sold. They also need Pix.
 */
export function imagesEnabled(env: Env): boolean {
  return ["on", "no-sales"].includes(env.AI_IMAGES) && Boolean(env.OPENROUTER_API_KEY?.trim()) && pixEnabled(env);
}

type PixAnswer = { paid: true } | { paid: false; brCode: string; qr: string; expiresInMs: number };

export async function startPix(
  env: Env,
  request: Request,
  input: { id: string; editToken: string },
): Promise<PixAnswer> {
  if (!pixEnabled(env)) throw new HttpError(404, "O Pix não está disponível.");
  const card = await requireEditableCard(env, input.id, input.editToken);
  if (card.paid) return { paid: true };
  const manifest = JSON.parse(card.manifest_json) as { pix?: unknown; template?: string };
  if (manifest.pix) {
    throw new HttpError(409, "A caixinha é grátis. Não tem nada para pagar aqui.");
  }
  // A cartão híbrido is sold only once its art exists: the person saw what they pay for.
  const hybrid = manifest.template === "hibrido";
  if (hybrid) {
    const ready = await env.DB.prepare("SELECT 1 FROM hybrids WHERE card_id = ? AND status = 'done'").bind(card.id).first();
    if (!ready) throw new HttpError(409, "O cartão ainda não está pronto. Espere ele aparecer para pagar.");
  }
  return sell(env, request, {
    owner: card.id,
    cents: hybrid ? HYBRID_PRICE_CENTS : PRICE_CENTS,
    description: hybrid ? "Holocard: liberar o link de um cartão com IA" : "Holocard: extras de um cartão",
    paidBefore: 0,
    isPaid: async () => Boolean((await requireEditableCard(env, input.id, input.editToken)).paid),
  });
}

/** A pack of AI pictures for a wallet, which may buy as many as it wants, one Pix at a time. */
export async function startImagePix(
  env: Env,
  request: Request,
  wallet: string,
  pack: (typeof IMAGE_PACKS)[number],
): Promise<PixAnswer> {
  // Another pack was picked. The old code can still be paid, and is still honored.
  await env.DB.prepare(
    "UPDATE orders SET status = 'expired' WHERE card_id = ? AND status = 'pending' AND credits NOT IN (0, ?)",
  )
    .bind(wallet, pack.images)
    .run();
  const countPaid = async () =>
    (
      await env.DB.prepare("SELECT COUNT(*) AS count FROM orders WHERE card_id = ? AND status = 'paid'")
        .bind(wallet)
        .first<{ count: number }>()
    )?.count ?? 0;
  const paidBefore = await countPaid();
  return sell(env, request, {
    owner: wallet,
    cents: pack.cents,
    description: `Holocard: ${pack.images === 1 ? "1 imagem feita por IA" : `${pack.images} imagens feitas por IA`}`,
    credits: pack.images,
    paidBefore,
    isPaid: async () => (await countPaid()) > paidBefore,
  });
}

interface Sale {
  /** Goes in orders.card_id. */
  owner: string;
  cents: number;
  description: string;
  credits?: number;
  /** Paid orders of this owner when the sale began. One more means there is nothing left to charge. */
  paidBefore: number;
  isPaid: () => Promise<boolean>;
}

/** AbacatePay answered that it has no such code. */
class UnknownCode extends Error {}

/** A wallet can have several codes out, and any of them may be the one that was paid. */
const PACK_CHECKS = 10;

async function sell(env: Env, request: Request, sale: Sale): Promise<PixAnswer> {
  await env.DB.prepare(
    "UPDATE orders SET status = 'expired' WHERE card_id = ? AND status = 'pending' AND expires_at <= ?",
  )
    .bind(sale.owner, Date.now() + REUSE_MARGIN_MS)
    .run();
  const pending = await env.DB.prepare("SELECT * FROM orders WHERE card_id = ? AND status = 'pending'")
    .bind(sale.owner)
    .first<OrderRow>();
  if (pending?.br_code && pending.qr) {
    return {
      paid: false,
      brCode: pending.br_code,
      qr: pending.qr,
      expiresInMs: pending.expires_at - Date.now(),
    };
  }

  const key = await sha256(`${env.RATE_LIMIT_SALT ?? "holocard-local"}:pix:${clientAddress(request)}`);
  if (!(await consumeLimit(env, key, 10, "hour"))) {
    await track(env, "limit_hit", { dims: { limit: "pix" } });
    throw new HttpError(429, "Você já gerou muitos Pix. Aguarde uma hora e tente de novo.");
  }

  // If the webhook never arrived, the previous Pix may be paid: ask before charging again.
  const previous = await syncUnpaid(env, sale.owner, sale.credits ? PACK_CHECKS : 1, resolveOrigin(request, env));
  // Of several packs, one may be found while another could not be checked.
  if ((sale.credits || previous.failed === 0) && previous.asked > 0 && (await sale.isPaid())) return { paid: true };
  if (previous.failed > 0) {
    throw new HttpError(503, "Não conseguimos conferir seu Pix anterior. Tente de novo em um minuto.");
  }

  // Claims the card before the paid call. An abandoned claim lasts 30 seconds.
  // The webhook may confirm the previous Pix at any point above, so the claim checks again.
  const orderId = crypto.randomUUID();
  const now = Date.now();
  const claim = await env.DB.prepare(
    `INSERT OR IGNORE INTO orders (id, card_id, amount_cents, expires_at, created_at)
     SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM orders WHERE card_id = ? AND status = 'paid') <= ?`,
  )
    .bind(orderId, sale.owner, sale.cents, now + REUSE_MARGIN_MS + 30_000, now, sale.owner, sale.paidBefore)
    .run();
  if (claim.meta.changes !== 1) {
    if (await sale.isPaid()) return { paid: true };
    throw new HttpError(409, "Seu Pix já está sendo gerado. Espere alguns segundos e tente de novo.");
  }

  try {
    if (sale.credits) {
      await env.DB.prepare("UPDATE orders SET credits = ? WHERE id = ?").bind(sale.credits, orderId).run();
    }
    const charge = await createCharge(env, orderId, sale);
    await env.DB.prepare(
      "UPDATE orders SET charge_id = ?, br_code = ?, qr = ?, expires_at = ?, is_test = ? WHERE id = ?",
    )
      .bind(charge.id, charge.brCode, charge.qr, charge.expiresAt, charge.test ? 1 : 0, orderId)
      .run();
    await track(env, "pix_created", { dims: { order: orderId, test: charge.test, ...(sale.credits && { credits: sale.credits }) } });
    return { paid: false, brCode: charge.brCode, qr: charge.qr, expiresInMs: charge.expiresAt - Date.now() };
  } catch (error) {
    console.error(JSON.stringify({ event: "pix_create_failed", order: orderId, error: String(error) }));
    await env.DB.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").bind(orderId).run();
    throw new HttpError(503, "O Pix não respondeu agora. Nada foi cobrado. Tente de novo em um minuto.");
  }
}

async function createCharge(env: Env, orderId: string, sale: Sale) {
  const { ok, status, data } = await callProvider(env, "/transparents/create", {
    method: "PIX",
    data: {
      amount: sale.cents,
      description: sale.description,
      expiresIn: CHARGE_SECONDS,
      externalId: orderId,
      metadata: { app: APP, orderId, cardId: sale.owner },
    },
  });
  const image = typeof data?.brCodeBase64 === "string" ? data.brCodeBase64.replace(/^data:image\/png;base64,/, "") : "";
  if (
    !ok ||
    typeof data?.id !== "string" ||
    typeof data.brCode !== "string" ||
    !data.brCode ||
    data.amount !== sale.cents ||
    !/^[A-Za-z0-9+/]+=*$/.test(image)
  ) {
    throw new Error(`unexpected answer from the provider (${status})`);
  }
  return {
    id: data.id,
    brCode: data.brCode,
    qr: `data:image/png;base64,${image}`,
    expiresAt: Date.parse(String(data.expiresAt)) || Date.now() + CHARGE_SECONDS * 1000,
    test: data.devMode === true,
  };
}

/** Asks AbacatePay about the newest codes that nobody told us were paid. */
async function syncUnpaid(env: Env, owner: string, limit: number, origin: string) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM orders WHERE card_id = ? AND charge_id IS NOT NULL AND status IN ('pending', 'expired')
     ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(owner, limit)
    .all<OrderRow>();
  let failed = 0;
  // One at a time: the limit of reads at AbacatePay is shared with everything else we sell there.
  for (const order of results) {
    try {
      await syncOrder(env, order, origin);
    } catch (error) {
      if (order.credits && error instanceof UnknownCode) continue; // nobody can have paid it
      console.error(JSON.stringify({ event: "pix_check_failed", order: order.id, error: String(error) }));
      if (++failed === 2) break; // it is out, and each try can take 15 seconds
    }
  }
  return { asked: results.length, failed };
}

/** The person says they paid for a pack. */
export async function checkImagePix(env: Env, request: Request, wallet: string): Promise<void> {
  // Anyone can invent a wallet, so an unknown one leaves before anything is written or asked.
  if (!(await env.DB.prepare("SELECT 1 FROM orders WHERE card_id = ? LIMIT 1").bind(wallet).first())) {
    throw new HttpError(404, "Não achamos nenhum Pix seu. Se você pagou em outro aparelho, abra o seu link de lá.");
  }
  const salt = env.RATE_LIMIT_SALT ?? "holocard-local";
  const key = await sha256(`${salt}:pixcheck:${wallet}`);
  const address = await sha256(`${salt}:pixcheck:${clientAddress(request)}`);
  if (!(await consumeLimit(env, key, 1, "minute"))) {
    throw new HttpError(429, "Acabamos de conferir. Espere um minuto e tente de novo.");
  }
  if (!(await consumeLimit(env, key, 12, "hour"))) {
    throw new HttpError(429, "Você já conferiu muitas vezes. Se pagou, os créditos aparecem aqui sozinhos. Tente de novo em uma hora.");
  }
  if (!(await consumeLimit(env, address, 30, "hour"))) {
    throw new HttpError(429, "Muita gente conferiu pela mesma rede agora. Se você pagou, os créditos aparecem aqui sozinhos. Tente de novo em uma hora.");
  }
  const { failed } = await syncUnpaid(env, wallet, PACK_CHECKS, resolveOrigin(request, env));
  if (failed > 0) {
    throw new HttpError(503, "Não conseguimos conferir todos os seus Pix agora. Não pague de novo. Tente em um minuto.");
  }
}

/** Asks AbacatePay about a charge and applies the answer with the webhook's own checks. False when it is not in the answer. */
async function syncOrder(env: Env, order: OrderRow, origin: string): Promise<boolean> {
  // Not /transparents/check: it answers without the amount, the metadata and devMode.
  const answer = await callProvider(env, `/transparents/list?id=${encodeURIComponent(order.charge_id ?? "")}`);
  // Their documented answer for "not found" is a 400 with the reason. A bare 404 can be anything.
  if ([400, 404].includes(answer.status) && answer.refused && /not found/i.test(answer.error)) throw new UnknownCode(answer.error);
  if (!answer.ok || !Array.isArray(answer.data)) throw new Error(answer.error || `status ${answer.status}`);
  const charge = (answer.data as Charge[]).find((item) => item?.id === order.charge_id);
  const event = charge?.status === "REFUNDED" ? "transparent.refunded" : "transparent.completed";
  const result = await applyEvent(env, { event, devMode: charge?.devMode, data: { transparent: charge } }, origin);
  if (charge?.status === "PAID" && result === "ignored") throw new Error("paid, but it does not match the order");
  return charge !== undefined;
}

/** Without a body it is a GET. */
async function callProvider(env: Env, path: string, body?: unknown) {
  const response = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${env.ABACATEPAY_API_KEY}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  const answer = (await response.json().catch(() => null)) as {
    data?: Record<string, unknown> | null;
    error?: unknown;
    success?: unknown;
  } | null;
  return {
    ok: response.ok && !answer?.error,
    refused: answer?.success === false,
    status: response.status,
    data: answer?.data,
    error: typeof answer?.error === "string" ? answer.error : "",
  };
}

/**
 * The only way to unlock a card. Fails closed. A failure of ours is a 5xx, which
 * AbacatePay sends again for about 18 hours; a 4xx is never sent again.
 */
export async function receivePixWebhook(env: Env, request: Request, origin: string): Promise<Response> {
  const secret = env.ABACATEPAY_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "not configured" }, { status: 503 });
  const received =
    request.headers.get("x-webhook-secret") ?? new URL(request.url).searchParams.get("webhookSecret") ?? "";
  const raw = await request.arrayBuffer(); // the signature covers the exact bytes
  const signature = request.headers.get("x-webhook-signature") ?? "";
  if (!timingSafeEqual(received, secret) || !(await signatureMatches(raw, signature))) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  let event: WebhookEvent;
  try {
    event = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  return Response.json({ result: await applyEvent(env, event, origin) });
}

interface Charge {
  id?: unknown;
  status?: unknown;
  amount?: unknown;
  devMode?: unknown;
  metadata?: { app?: unknown; orderId?: unknown; cardId?: unknown } | null;
}

interface WebhookEvent {
  event?: unknown;
  devMode?: unknown;
  data?: { transparent?: Charge };
}

async function applyEvent(
  env: Env,
  event: WebhookEvent | null,
  origin: string,
): Promise<"paid" | "refunded" | "duplicate" | "ignored"> {
  const charge = event?.data?.transparent;
  // Not ours: a 2xx and nothing else.
  if (!event || !charge || typeof charge.id !== "string" || charge.metadata?.app !== APP) return "ignored";

  const order = await env.DB.prepare("SELECT * FROM orders WHERE charge_id = ?")
    .bind(charge.id)
    .first<OrderRow>();
  if (
    !order ||
    charge.metadata.orderId !== order.id ||
    charge.metadata.cardId !== order.card_id ||
    charge.amount !== order.amount_cents ||
    (event.devMode === true && !order.is_test)
  ) {
    console.error(JSON.stringify({ event: "pix_webhook_mismatch", charge: charge.id, order: order?.id ?? null }));
    return "ignored";
  }

  if (event.event === "transparent.completed" && charge.status === "PAID") return markPaid(env, order, origin);
  // A lost dispute takes the money back, like a refund.
  if (
    event.event === "transparent.lost" ||
    ((event.event === "transparent.refunded" || event.event === "transparent.disputed") &&
      charge.status === "REFUNDED")
  ) {
    return markRefunded(env, order, origin);
  }
  return "ignored";
}

async function markPaid(env: Env, order: OrderRow, origin: string): Promise<"paid" | "duplicate"> {
  // One transaction, the order last: the rest happens only while it is still unpaid,
  // so a repeat never records revenue or asks for a refund again.
  const now = Date.now();
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO events (name, value, dims, ts)
       SELECT 'revenue_brl', amount_cents / 100.0, ?, ? FROM orders
       WHERE id = ? AND status IN ('pending', 'expired') AND is_test = 0`,
    ).bind(JSON.stringify({ order: order.id, ...(order.credits && { credits: order.credits }) }), now, order.id),
    // A pack needs no card, and buying two is not a mistake. But a code still on screen would ask
    // for a second payment, so it is put away. If it gets paid anyway, it is honored.
    order.credits ? env.DB.prepare(
      `UPDATE orders SET status = 'expired' WHERE card_id = ? AND status = 'pending' AND id != ?
         AND EXISTS (SELECT 1 FROM orders WHERE id = ? AND status IN ('pending', 'expired'))`,
    ).bind(order.card_id, order.id, order.id) : env.DB.prepare(
      `INSERT INTO messages (id, room, author, content, created_at)
       SELECT ?, ?, 'site', 'Pix pago que precisa de reembolso. ' || problem || char(10) || 'Pedido: ' || id, ?
       FROM (
         SELECT id, CASE
           WHEN NOT EXISTS (SELECT 1 FROM cards WHERE cards.id = orders.card_id) THEN 'O cartão foi apagado.'
           WHEN EXISTS (SELECT 1 FROM orders AS other WHERE other.card_id = orders.card_id AND other.status = 'paid')
             THEN 'O cartão já estava pago: cobrança em dobro.'
         END AS problem
         FROM orders WHERE id = ? AND status IN ('pending', 'expired')
       ) WHERE problem IS NOT NULL`,
    ).bind(crypto.randomUUID(), PAYMENTS_ROOM, now, order.id),
    // Never from 'refunded': a late "paid" must not undo a refund.
    env.DB.prepare(
      "UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ? AND status IN ('pending', 'expired')",
    ).bind(now, order.id),
  ]);
  // Always, from the database: a repeat, or the slower of two deliveries at once,
  // fixes a page the other one failed to publish.
  await republishCard(env, order.card_id, origin);
  const paid = results.at(-1)?.meta.changes === 1;
  if (paid && order.amount_cents === HYBRID_PRICE_CENTS && !order.credits) {
    await track(env, "unlock_paid", { value: order.amount_cents / 100, dims: { order: order.id, test: order.is_test === 1 } });
  }
  return paid ? "paid" : "duplicate";
}

async function markRefunded(env: Env, order: OrderRow, origin: string): Promise<"refunded" | "duplicate"> {
  const update = await env.DB.prepare(
    "UPDATE orders SET status = 'refunded', refunded_at = ? WHERE id = ? AND status != 'refunded'",
  )
    .bind(Date.now(), order.id)
    .run();
  const changed = update.meta.changes === 1;
  if (changed) {
    await track(env, "pix_refunded", {
      value: order.amount_cents / 100,
      dims: { order: order.id, test: order.is_test === 1 },
    });
  }
  await republishCard(env, order.card_id, origin);
  return changed ? "refunded" : "duplicate";
}

/**
 * Owner only (MCP). The whole amount goes back. The card returns to the free version; a pack
 * loses the credits that were left, because only paid orders have credits.
 */
export async function refundOrder(env: Env, id: string, confirm: unknown, origin: string) {
  if (confirm !== true) throw new Error("Refund not made: pass confirm: true after the owner approves this order.");
  if (!env.ABACATEPAY_API_KEY) throw new Error("ABACATEPAY_API_KEY is not configured.");
  const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<OrderRow>();
  if (!order) throw new Error("Order not found.");
  if (order.status !== "paid" || !order.charge_id) throw new Error(`Only a paid order can be refunded (${order.status}).`);

  const answer = await callProvider(env, "/transparents/refund", {
    id: order.charge_id,
    reason: "Reembolso pedido pelo cliente.",
  }).catch((error) => {
    throw new Error(`No answer from AbacatePay (${String(error)}). Check the dashboard before trying again.`);
  });
  // Asking twice is safe: they refuse the second one, and that tells us the first worked.
  const done = answer.ok ? answer.data?.status === "COMPLETE" : /já foi reembolsada/i.test(answer.error);
  if (!answer.ok && !done) throw new Error(`AbacatePay refused the refund: ${answer.error || answer.status}`);
  if (!done) return { id, status: "paid", note: "Refund accepted; it takes effect here when the webhook confirms it." };
  await markRefunded(env, order, origin);
  return { id, status: "refunded" };
}

/** Owner only (MCP). For a payment whose webhook never arrived. */
export async function checkOrder(env: Env, id: string, origin: string) {
  if (!env.ABACATEPAY_API_KEY) throw new Error("ABACATEPAY_API_KEY is not configured.");
  const find = () => env.DB.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first<OrderRow>();
  const order = await find();
  if (!order?.charge_id) throw new Error(order ? "This order never got a charge." : "Order not found.");
  if (!(await syncOrder(env, order, origin))) throw new Error("AbacatePay did not find this code.");
  return { id, before: order.status, status: (await find())?.status };
}

export async function listOrders(env: Env, cardId: string | null) {
  const { results } = await env.DB.prepare(
    `SELECT id, card_id, charge_id, amount_cents, status, is_test, created_at, expires_at, paid_at, refunded_at,
       EXISTS (SELECT 1 FROM cards WHERE cards.id = orders.card_id) AS card_exists, credits,
       (SELECT COUNT(*) FROM ai_images WHERE order_id = orders.id AND status != 'failed') AS images_used
     FROM orders WHERE ? IS NULL OR card_id = ?
     ORDER BY status = 'paid' DESC, created_at DESC LIMIT 50`,
  )
    .bind(cardId, cardId)
    .all();
  return { orders: results };
}

async function signatureMatches(raw: ArrayBuffer, signature: string): Promise<boolean> {
  return crypto.subtle.verify("HMAC", await signingKey(), Buffer.from(signature, "base64"), raw);
}

/** What AbacatePay sends in X-Webhook-Signature. The tests sign with it. */
export async function signPixWebhook(raw: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", await signingKey(), new TextEncoder().encode(raw));
  return Buffer.from(signature).toString("base64");
}

function signingKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(SIGNING_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
