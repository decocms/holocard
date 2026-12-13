import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import { createCard, deleteCard, updateCardManifest } from "../src/worker/cards";
import { signPixWebhook } from "../src/worker/pix";

const { default: worker } = await import("../src/worker/index");

const SECRET = "s".repeat(32);
const origin = "https://holocard.test";
const realFetch = globalThis.fetch;
// biome-ignore lint/suspicious/noExplicitAny: scripted provider answers.
type Json = any;

let calls: Array<{ path: string; body: Json }>;
let provider: (path: string, body: Json) => Response | Promise<Response>;
beforeEach(() => {
  calls = [];
  provider = (path, body) =>
    path.endsWith("/refund")
      ? Response.json({ success: true, error: null, data: { id: "tran_1", status: "COMPLETE" } })
      : charge(body);
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const call = { path: new URL(url).pathname, body: JSON.parse(String(init.body)) };
    calls.push(call);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    return provider(call.path, call.body);
  }) as unknown as typeof fetch;
});
afterEach(() => void (globalThis.fetch = realFetch));

const charge = (body: Json, extra = {}) =>
  Response.json({
    data: {
      id: `pix_char_${calls.length}`,
      amount: body.data.amount,
      brCode: `000201-${calls.length}`,
      brCodeBase64: "data:image/png;base64,iVBO",
      expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
      devMode: false,
      ...extra,
    },
  });

async function setup({ enabled = true } = {}) {
  const app = createEnv();
  if (enabled) Object.assign(app.env, { ABACATEPAY_API_KEY: "k", ABACATEPAY_WEBHOOK_SECRET: SECRET });
  const card = await createCard(app.env, {
    prompt: "Um abraço para a família toda",
    password: "senha-de-teste",
    consent: true,
    photo: PHOTO,
    origin,
  });
  const pending: Array<Promise<unknown>> = [];
  const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
  const request = async (path: string, init?: RequestInit) => {
    const response = await worker.fetch(new Request(origin + path, init), app.env, context as unknown as ExecutionContext);
    await Promise.all(pending);
    return response;
  };
  const startPix = (init: RequestInit = {}) =>
    request(`/api/cards/${card.id}/pix`, { method: "POST", headers: { "x-edit-token": card.editToken }, ...init });
  const send = async (raw: string, { secret = SECRET, signature }: { secret?: string; signature?: string } = {}) =>
    request("/api/pix/webhook", {
      method: "POST",
      headers: { "x-webhook-secret": secret, "x-webhook-signature": signature ?? (await signPixWebhook(raw)) },
      body: raw,
    });
  const orders = () => app.db.query("SELECT * FROM orders ORDER BY created_at, rowid").all() as Json[];
  /** The documented payload for one of our orders, newest by default. */
  const event = (change: Json = {}, name = "transparent.completed", order = orders().at(-1)) =>
    JSON.stringify({
      id: "log_1",
      event: name,
      apiVersion: 2,
      devMode: false,
      ...change.event,
      data: {
        transparent: {
          id: order.charge_id,
          externalId: null,
          amount: 990,
          status: name === "transparent.completed" ? "PAID" : "REFUNDED",
          metadata: { app: "holocard", orderId: order.id, cardId: order.card_id },
          ...change.charge,
        },
        customer: { name: "Maria Santos", taxId: "529.***.247-**" },
      },
    });
  const result = async (raw: string) => {
    const response = await send(raw);
    expect(response.status).toBe(200);
    return ((await response.json()) as Json).result;
  };
  const page = async () => (await request(`/${card.slug}`)).text();
  const save = (finishes: Json) =>
    updateCardManifest(app.env, {
      id: card.id,
      manifest: { ...card.manifest, finishes },
      origin,
      editToken: card.editToken,
    });
  const mcp = async (name: string, args: Json = {}) =>
    (await (
      await request("/mcp", {
        method: "POST",
        headers: { authorization: "Bearer test-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      })
    ).json()) as Json;
  return { ...app, card, request, startPix, send, orders, event, result, page, save, mcp };
}

const SEAL = 'class="holo-chip"';

describe("charge", () => {
  test("has the server's price, whatever the browser sends", async () => {
    const app = await setup();
    const response = await app.startPix({ body: JSON.stringify({ amount: 1, priceCents: 1 }) });
    expect(await response.json()).toMatchObject({ paid: false, brCode: "000201-1", qr: "data:image/png;base64,iVBO" });
    expect(calls[0]?.path).toBe("/v2/transparents/create");
    expect(calls[0]?.body.data).toMatchObject({ amount: 990, metadata: { app: "holocard", cardId: app.card.id } });
    expect(app.orders()).toMatchObject([{ amount_cents: 990, status: "pending", charge_id: "pix_char_1" }]);
    expect(events(app.db, "pix_created")).toHaveLength(1);
    expect(await app.page()).toContain(SEAL); // asking for a Pix unlocks nothing
  });

  test("needs the card's edit key", async () => {
    const app = await setup();
    expect((await app.startPix({ headers: {} })).status).toBe(401);
    expect((await app.startPix({ headers: { "x-edit-token": "outra" } })).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  test("a valid one is reused, even when asked twice at once; an expired one is replaced", async () => {
    const app = await setup();
    const statuses = (await Promise.all([app.startPix(), app.startPix()])).map((response) => response.status);
    expect(statuses).toContain(200);
    expect((await (await app.startPix()).json()) as Json).toMatchObject({ brCode: "000201-1" });
    expect(calls).toHaveLength(1);
    app.db.run("UPDATE orders SET expires_at = ?", [Date.now()]);
    expect((await (await app.startPix()).json()) as Json).toMatchObject({ brCode: "000201-2" });
    expect(app.orders().map((order) => order.status)).toEqual(["expired", "pending"]);
  });

  test("a provider failure or a different amount shows no Pix and allows a retry, up to the limit", async () => {
    const app = await setup();
    for (const answer of [
      () => Promise.reject(new DOMException("slow", "TimeoutError")),
      () => new Response("down", { status: 500 }),
      (body: Json) => charge(body, { amount: 991 }),
      (body: Json) => charge(body, { brCodeBase64: '"><script>' }),
    ]) {
      provider = (_path, body) => answer(body);
      const response = await app.startPix();
      expect(response.status).toBe(503);
      expect(((await response.json()) as Json).error).toContain("Nada foi cobrado");
    }
    for (let attempt = 4; attempt < 10; attempt++) await app.startPix();
    expect((await app.startPix()).status).toBe(429);
    expect(calls).toHaveLength(10);
    expect(events(app.db, "pix_created")).toHaveLength(0);
  });
});

describe("webhook", () => {
  test("fails closed: no secret, wrong secret, bad signature, changed body", async () => {
    const app = await setup();
    await app.startPix();
    const raw = app.event();
    expect((await app.send(raw, { secret: "outro" })).status).toBe(401);
    expect((await app.send(raw, { secret: "" })).status).toBe(401);
    expect((await app.send(raw, { signature: "AAAA" })).status).toBe(401);
    expect((await app.send(raw, { signature: "" })).status).toBe(401);
    expect((await app.send(`${raw} `, { signature: await signPixWebhook(raw) })).status).toBe(401);
    app.env.ABACATEPAY_WEBHOOK_SECRET = undefined;
    expect((await app.send(raw, { secret: "" })).status).toBe(503);
    expect(app.orders()[0].status).toBe("pending");
    expect(events(app.db, "revenue_brl")).toHaveLength(0);
    expect(await app.page()).toContain(SEAL);
  });

  test("unlocks the card once; a repeat changes nothing", async () => {
    const app = await setup();
    await app.startPix();
    expect(await app.result(app.event())).toBe("paid");
    const [order] = app.orders();
    const html = await app.page();
    expect(html).not.toContain(SEAL);
    expect(html).toContain("/denunciar/");
    expect(await app.result(app.event())).toBe("duplicate");
    expect(app.orders()).toEqual([order]);
    expect(await app.page()).toBe(html);
    expect(events(app.db, "revenue_brl").map((row) => row.value)).toEqual([9.9]);
    expect(app.db.query("SELECT * FROM messages").all()).toEqual([]);
    expect((await (await app.startPix()).json()) as Json).toEqual({ paid: true });
    expect(calls).toHaveLength(1);
  });

  test("a page that failed to publish is fixed by the next delivery", async () => {
    const app = await setup();
    await app.startPix();
    const put = app.env.CARDS.put;
    app.env.CARDS.put = () => Promise.reject(new Error("R2 down"));
    expect((await app.send(app.event())).status).toBe(500);
    app.env.CARDS.put = put;
    expect(await app.result(app.event())).toBe("duplicate");
    expect(await app.page()).not.toContain(SEAL);
    expect(events(app.db, "revenue_brl")).toHaveLength(1);
  });

  test("ignores another product of the same account with a 2xx and changes nothing", async () => {
    const app = await setup();
    await app.startPix();
    const before = [app.orders(), app.db.query("SELECT COUNT(*) AS n FROM events").get()];
    const others = [
      app.event({ charge: { id: "pix_char_other", metadata: { app: "other" } } }),
      app.event({ charge: { id: "pix_char_other", metadata: null } }),
      app.event({ charge: { id: "pix_char_other" } }), // our marker, a charge we never made
      app.event({ charge: { metadata: { app: "other" } } }), // our charge id, not our marker
      JSON.stringify({ event: "checkout.completed", data: { checkout: { id: "bill_1", status: "PAID" } } }),
      "null",
    ];
    for (const raw of others) expect(await app.result(raw)).toBe("ignored");
    expect([app.orders(), app.db.query("SELECT COUNT(*) AS n FROM events").get()]).toEqual(before);
    expect(await app.page()).toContain(SEAL);
  });

  test("wrong amount, card, order, status or test mode does not unlock", async () => {
    const app = await setup();
    await app.startPix();
    const [order] = app.orders();
    const metadata = { app: "holocard", orderId: order.id, cardId: order.card_id };
    for (const change of [
      { charge: { amount: 100 } },
      { charge: { amount: "990" } },
      { charge: { metadata: { ...metadata, cardId: "outro" } } },
      { charge: { metadata: { ...metadata, orderId: "outro" } } },
      { charge: { status: "PENDING" } },
      { event: { devMode: true } },
    ]) {
      expect(await app.result(app.event(change))).toBe("ignored");
    }
    expect(app.orders()).toEqual([order]);
    expect(await app.page()).toContain(SEAL);
  });

  test("test-mode charges unlock but are not revenue", async () => {
    const app = await setup();
    provider = (_path, body) => charge(body, { devMode: true });
    await app.startPix();
    expect(await app.result(app.event({ event: { devMode: true } }))).toBe("paid");
    expect(events(app.db, "revenue_brl")).toHaveLength(0);
  });

  test("a refund wins over a paid event that arrives late", async () => {
    const app = await setup();
    await app.startPix();
    expect(await app.result(app.event({}, "transparent.refunded"))).toBe("refunded");
    expect(await app.result(app.event())).toBe("duplicate");
    expect(app.orders()[0].status).toBe("refunded");
    expect(await app.page()).toContain(SEAL);
    expect(events(app.db, "revenue_brl")).toHaveLength(0);
  });

  test("an open dispute changes nothing; a lost one takes the extras back", async () => {
    const app = await setup();
    await app.startPix();
    await app.result(app.event());
    expect(await app.result(app.event({ charge: { status: "UNDER_DISPUTE" } }, "transparent.disputed"))).toBe("ignored");
    expect(await app.page()).not.toContain(SEAL);
    expect(await app.result(app.event({}, "transparent.disputed"))).toBe("refunded");
    expect(await app.page()).toContain(SEAL);
  });

  test("paying for a deleted card, or twice, keeps the order and warns the owner", async () => {
    const app = await setup();
    await app.startPix();
    const first = app.event();
    app.db.run("UPDATE orders SET expires_at = 0");
    await app.startPix();
    await app.result(app.event());
    expect(await app.result(first)).toBe("paid");
    await deleteCard(app.env, { id: app.card.id, origin, editToken: app.card.editToken });
    expect(app.orders().map((order) => order.status)).toEqual(["paid", "paid"]);

    const other = await setup();
    await other.startPix();
    await deleteCard(other.env, { id: other.card.id, origin, editToken: other.card.editToken });
    expect(await other.result(other.event())).toBe("paid");
    expect([...other.objects.keys()]).toEqual([]);
    const warnings = (db: typeof app.db) => db.query("SELECT room, content FROM messages").all() as Json[];
    expect(warnings(app.db)).toMatchObject([{ room: "pagamentos", content: expect.stringContaining("em dobro") }]);
    expect(warnings(other.db)).toMatchObject([{ room: "pagamentos", content: expect.stringContaining("apagado") }]);
  });
});

describe("finishes", () => {
  test("refused before the Pix, saved after it, gone after a refund", async () => {
    const app = await setup();
    const refused = await app.save(["snow"]).catch((error) => error);
    expect(refused.status).toBe(402);
    expect(app.db.query("SELECT manifest_json FROM cards WHERE manifest_json LIKE '%snow%'").all()).toEqual([]);
    await app.startPix();
    await app.result(app.event());
    expect((await app.save(["snow", "frame"])).manifest.finishes).toEqual(["snow", "frame"]);
    expect(await app.page()).toContain('data-finishes="snow frame"');
    expect((await app.save(undefined)).manifest.finishes).toEqual(["snow", "frame"]);

    const { id } = app.orders()[0];
    expect((await app.mcp("refund_order", { id })).error.message).toContain("confirm: true");
    expect((await app.mcp("refund_order", { id, confirm: "true" })).error.message).toContain("confirm: true");
    expect(calls).toHaveLength(1);
    const answer = await app.mcp("refund_order", { id, confirm: true });
    expect(answer.result.structuredContent).toEqual({ id, status: "refunded" });
    expect(calls[1]).toMatchObject({ path: "/v2/transparents/refund", body: { id: "pix_char_1" } });
    const html = await app.page();
    expect(html).toContain(SEAL);
    expect(html).not.toContain("data-finishes=");
    expect(await app.result(app.event({}, "transparent.refunded"))).toBe("duplicate");
    expect(events(app.db, "pix_refunded")).toHaveLength(1);
    const listed = await app.mcp("list_orders");
    expect(listed.result.structuredContent.orders).toMatchObject([{ id, status: "refunded", card_exists: 1 }]);
  });

  test("a refused refund leaves the card paid; one already made is recognized", async () => {
    const app = await setup();
    await app.startPix();
    await app.result(app.event());
    const { id } = app.orders()[0];
    provider = () => Response.json({ success: false, data: null, error: "INSUFFICIENT_FUNDS" }, { status: 400 });
    expect((await app.mcp("refund_order", { id, confirm: true })).error.message).toContain("INSUFFICIENT_FUNDS");
    expect(await app.page()).not.toContain(SEAL);
    provider = () => Response.json({ error: "Esta cobrança já foi reembolsada." }, { status: 400 });
    expect((await app.mcp("refund_order", { id, confirm: true })).result.structuredContent.status).toBe("refunded");
  });
});

describe("switched off", () => {
  test("without both secrets there is no Pix and no new page", async () => {
    const app = await setup({ enabled: false });
    for (const secrets of [{}, { ABACATEPAY_API_KEY: "k" }]) {
      Object.assign(app.env, secrets);
      expect((await (await app.request("/api/pix")).json()) as Json).toEqual({ enabled: false });
      expect((await app.startPix()).status).toBe(404);
      for (const path of ["/termos", "/privacidade", "/reembolso"]) {
        expect((await app.request(path)).status).toBe(404);
      }
    }
    expect(calls).toHaveLength(0);
    expect(await app.page()).toContain(SEAL);
    app.env.ABACATEPAY_WEBHOOK_SECRET = SECRET;
    expect((await (await app.request("/api/pix")).json()) as Json).toEqual({ enabled: true, priceCents: 990 });
    expect((await app.request("/termos")).status).toBe(200);
  });

  test("cards work before the migration; a payment then waits for a retry", async () => {
    const app = await setup();
    app.db.run("DROP TABLE orders");
    const card = await createCard(app.env, {
      prompt: "Um abraço para todos",
      password: "senha-de-teste",
      consent: true,
      photo: PHOTO,
      origin,
    });
    expect((await app.request(`/${card.slug}`)).status).toBe(200);
    expect((await app.request(`/media/${card.id}/photo`)).status).toBe(200);
    expect((await app.save(undefined)).paid).toBe(false);
    expect((await app.startPix()).status).toBe(500);
    const order = { id: "o", card_id: card.id, charge_id: "pix_char_1" };
    expect((await app.send(app.event({}, "transparent.completed", order))).status).toBe(500);
    expect(calls).toHaveLength(0);
  });
});
