import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import { sha256 } from "../src/worker/auth";
import { createCard } from "../src/worker/cards";
import { signPixWebhook } from "../src/worker/pix";

const { default: worker, ImageJob } = await import("../src/worker/index");
const { drawImage, eraseOldImages } = await import("../src/worker/images");

// biome-ignore lint/suspicious/noExplicitAny: scripted answers.
type Json = any;
const origin = "https://holocard.test";
const SECRET = "s".repeat(32);
const KEY = "a".repeat(64);
const JPEG = Buffer.from(PHOTO).toString("base64");
const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

let charges: Json[];
let drawn: Json[];
let model: () => Response | Promise<Response>;
/** What AbacatePay says about a charge, when asked. */
let listed: Json[];
let asked: number;
let atOnce: number;
let mostAtOnce: number;
let provider: (() => Response) | null;
beforeEach(() => {
  charges = [];
  drawn = [];
  listed = [];
  asked = atOnce = mostAtOnce = 0;
  provider = null;
  model = () => Response.json({ data: [{ b64_json: JPEG }], usage: { cost: 0.05 } });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (url.startsWith("https://openrouter.ai/")) {
      drawn.push(body);
      return model();
    }
    if (url.includes("/list")) {
      asked++;
      mostAtOnce = Math.max(mostAtOnce, ++atOnce);
      await Bun.sleep(0);
      atOnce--;
      const id = new URL(url).searchParams.get("id");
      return provider?.() ?? Response.json({ data: listed.filter((charge) => charge.id === id) });
    }
    if (url.endsWith("/refund")) return Response.json({ data: { status: "COMPLETE" } });
    charges.push(body.data);
    return Response.json({
      data: {
        id: `char_${charges.length}`,
        amount: body.data.amount,
        brCode: `code-${charges.length}`,
        brCodeBase64: "iVBO",
        expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
        devMode: false,
      },
    });
  }) as unknown as typeof fetch;
});

/** An error of OpenRouter. With a status of 200, it happened after the model started. */
const refusal = (code: number, metadata: Json, status = code) => () =>
  Response.json({ error: { code, message: "x", metadata } }, { status });

const ON = {
  ABACATEPAY_API_KEY: "k",
  ABACATEPAY_WEBHOOK_SECRET: SECRET,
  SELLER_NAME: "Loja",
  SELLER_CNPJ: "cnpj",
  SELLER_CONTACT: "contato",
  OPENROUTER_API_KEY: "o",
  AI_IMAGES: "on",
  IMAGE_MODEL: "image-model",
  DAILY_IMAGE_LIMIT: "100",
};

function setup(options: Parameters<typeof createEnv>[0] = {}) {
  const app = createEnv(options);
  const jobs: string[] = [];
  Object.assign(app.env, ON, {
    IMAGE_JOBS: { create: async ({ id }: { id: string }) => void jobs.push(id) },
  });
  const pending: Promise<unknown>[] = [];
  const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
  const request = async (path: string, body?: Json, headers: Record<string, string> = { "x-wallet-key": KEY }) => {
    const init = body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) };
    const response = await worker.fetch(new Request(origin + path, init), app.env, context as unknown as ExecutionContext);
    await Promise.all(pending);
    return response;
  };
  const state = async (key = KEY) => (await (await request("/api/images", undefined, { "x-wallet-key": key })).json()) as Json;
  const buy = (images: number, key = KEY) => request("/api/images/pix", { images }, { "x-wallet-key": key });
  const orders = () => app.db.query("SELECT * FROM orders ORDER BY rowid").all() as Json[];
  const charge = (order: Json, change: Json = {}) => ({
    id: order.charge_id,
    amount: order.amount_cents,
    status: "PAID",
    metadata: { app: "holocard", orderId: order.id, cardId: order.card_id },
    ...change,
  });
  const webhook = async (order: Json, name = "transparent.completed", change: Json = {}) => {
    const raw = JSON.stringify({
      event: name,
      devMode: false,
      data: { transparent: charge(order, { status: name.endsWith("completed") ? "PAID" : "REFUNDED", ...change }) },
    });
    const response = await worker.fetch(
      new Request(`${origin}/api/pix/webhook`, {
        method: "POST",
        headers: { "x-webhook-secret": SECRET, "x-webhook-signature": await signPixWebhook(raw) },
        body: raw,
      }),
      app.env,
      context as unknown as ExecutionContext,
    );
    expect(response.status).toBe(200);
    return ((await response.json()) as Json).result;
  };
  const paid = async (images: number, key = KEY) => {
    expect((await buy(images, key)).status).toBe(200);
    expect(await webhook(orders().at(-1))).toBe("paid");
  };
  const ask = (prompt = "uma capivara de gorro", id = crypto.randomUUID() as string, key = KEY) =>
    request("/api/images", { id, prompt }, { "x-wallet-key": key });
  /** Asks and runs the job to the end. */
  const make = async (prompt?: string) => {
    const response = await ask(prompt);
    expect(response.status).toBe(200);
    await drawImage(app.env, jobs.at(-1) as string);
    return (await state()).images[0];
  };
  const mcp = async (name: string, args: Json = {}) =>
    (
      (await (
        await request(
          "/mcp",
          { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } },
          { authorization: "Bearer test-token" },
        )
      ).json()) as Json
    ).result.structuredContent;
  return { ...app, jobs, request, state, buy, orders, charge, webhook, paid, ask, make, mcp };
}

describe("buying", () => {
  test("the server sets the price, keeps only a hash of the key, and credits once", async () => {
    const app = setup();
    for (const [images, cents] of [[1, 200], [7, 1000], [15, 2000]] as const) {
      expect((await app.buy(images)).status).toBe(200);
      expect(charges.at(-1)).toMatchObject({ amount: cents, metadata: { app: "holocard" } });
    }
    expect((await app.buy(1000)).status).toBe(400);
    expect((await app.buy(1, "curta")).status).toBe(401);
    expect(JSON.stringify([app.orders(), charges])).not.toContain(KEY);
    expect((await app.state()).credits).toBe(0);
    const order = app.orders().at(-1);
    expect(await app.webhook(order)).toBe("paid");
    expect(await app.webhook(order)).toBe("duplicate");
    expect(await Promise.all([app.webhook(order), app.webhook(order)])).toEqual(["duplicate", "duplicate"]);
    expect((await app.state()).credits).toBe(15);
    expect(events(app.db, "revenue_brl").map((row) => row.value)).toEqual([20]);
    expect(app.db.query("SELECT * FROM messages").all()).toEqual([]);
    expect((await app.state("b".repeat(64))).credits).toBe(0);
  });

  test("a code for another pack, or an expired one, is still honored if paid", async () => {
    const app = setup();
    await app.buy(1);
    await app.buy(7);
    expect(app.orders().map(({ status }) => status)).toEqual(["expired", "pending"]);
    expect((await app.state()).pix).toMatchObject({ brCode: "code-2", credits: 7 });
    await app.buy(7); // the same pack: the same code
    expect(charges).toHaveLength(2);
    expect(await app.webhook(app.orders()[0])).toBe("paid");
    expect((await app.state()).credits).toBe(1);
    app.db.run("UPDATE orders SET expires_at = 1 WHERE status = 'pending'");
    expect((await app.state()).pix).toBeNull();
    expect(await app.webhook(app.orders()[1])).toBe("paid");
    expect((await app.state()).credits).toBe(8);
    await app.paid(1); // one purchase does not block the next
    expect((await app.state()).credits).toBe(9);
  });

  test("a payment whose webhook was lost is found before a new charge", async () => {
    const app = setup();
    await app.buy(7);
    app.db.run("UPDATE orders SET expires_at = 1");
    listed = [app.charge(app.orders()[0])];
    const state = (await (await app.buy(7)).json()) as Json;
    expect(state).toMatchObject({ credits: 7, pix: null });
    expect(charges).toHaveLength(1);
  });

  test("the payment of an older code is found, by the button and before a new charge", async () => {
    for (const find of ["check", "buy"]) {
      const app = setup();
      [charges, listed] = [[], []];
      await app.buy(1);
      await app.buy(7);
      await app.buy(15);
      listed = [app.charge(app.orders()[0])]; // paid the first one, and its webhook was lost
      app.db.run("UPDATE orders SET expires_at = 1");
      const response = find === "check" ? await app.request("/api/images/check", {}) : await app.buy(7);
      expect((await response.json()) as Json).toMatchObject({ credits: 1, pix: null });
      expect(charges).toHaveLength(3);
    }
  });

  test("asking for a check is limited, reads one code at a time, and admits when there was no answer", async () => {
    const app = setup();
    const check = (key = KEY) => app.request("/api/images/check", {}, { "x-wallet-key": key });
    const nextMinute = () => app.db.run("DELETE FROM usage_limits WHERE length(window_start) = 16");
    expect((await check()).status).toBe(404); // an invented wallet writes and asks nothing
    expect(app.db.query("SELECT * FROM usage_limits").all()).toEqual([]);
    await app.buy(7);
    for (let index = 0; index < 30; index++) {
      app.db.run(
        "INSERT INTO orders (id, card_id, charge_id, amount_cents, status, expires_at, created_at, credits) SELECT ?1, card_id, ?1, 200, 'expired', 0, 1, 1 FROM orders LIMIT 1",
        [`o${index}`],
      );
    }
    const answers = await Promise.all(Array.from({ length: 12 }, () => check()));
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
    expect([asked, mostAtOnce]).toEqual([10, 1]);
    nextMinute();
    provider = () => new Response("down", { status: 500 });
    expect((await check()).status).toBe(503);
    expect(asked).toBe(12); // two tries are enough to know
    expect((await app.state()).credits).toBe(0);
    for (let time = 2; time < 12; time++) {
      nextMinute();
      expect((await check()).status).toBe(503);
    }
    nextMinute();
    const before = asked;
    expect((await check()).status).toBe(429);
    expect(asked).toBe(before);
  });

  test("one address cannot check for many wallets", async () => {
    const app = setup();
    const statuses: number[] = [];
    for (let index = 0; index < 31; index++) {
      const key = index.toString(16).padStart(64, "0");
      app.db.run("INSERT INTO orders (id, card_id, amount_cents, status, expires_at, created_at) VALUES (?, ?, 200, 'expired', 0, 1)", [
        `o${index}`,
        await sha256(key),
      ]);
      const response = await app.request("/api/images/check", {}, { "x-wallet-key": key });
      statuses.push(response.status);
      if (index === 30) expect(((await response.json()) as Json).error).toContain("mesma rede");
    }
    expect([statuses[29], statuses[30]]).toEqual([200, 429]);
  });

  test("a code that AbacatePay does not know blocks nothing; an outage does", async () => {
    const app = setup();
    await app.buy(1);
    app.db.run("UPDATE orders SET expires_at = 1");
    for (const unsure of [
      () => new Response("down", { status: 500 }),
      () => new Response("<h1>Not found</h1>", { status: 404 }),
      () => Response.json({ message: "not found" }, { status: 404 }),
      () => Response.json({ data: null, success: false, error: "Invalid id" }, { status: 400 }),
    ]) {
      provider = unsure;
      expect((await app.buy(1)).status).toBe(503);
    }
    for (const status of [400, 404]) {
      provider = () => Response.json({ data: null, success: false, error: "Pix QR Code not found" }, { status });
      expect((await app.buy(1)).status).toBe(200);
      app.db.run("UPDATE orders SET expires_at = 1");
    }
    expect(charges).toHaveLength(3);
  });

  test("the page keeps asking while a code that left the screen can be paid", async () => {
    const app = setup();
    expect((await app.state()).unpaid).toBe(false);
    await app.buy(1);
    await app.buy(7);
    await app.webhook(app.orders()[0]);
    expect(await app.state()).toMatchObject({ pix: null, unpaid: true, credits: 1 });
    await app.webhook(app.orders()[1]);
    expect(await app.state()).toMatchObject({ unpaid: false, credits: 8 });
    await app.buy(1);
    app.db.run("UPDATE orders SET created_at = created_at - ?", [36 * 60_000]);
    expect((await app.state()).unpaid).toBe(false);
  });

  test("a confirmed payment puts the other code away, once, and still honors it", async () => {
    const app = setup();
    await app.buy(1);
    await app.buy(7);
    await app.webhook(app.orders()[0]);
    expect(await app.state()).toMatchObject({ credits: 1, pix: null });
    expect(await app.webhook(app.orders()[1])).toBe("paid");
    await app.buy(15);
    expect(await app.webhook(app.orders()[0])).toBe("duplicate"); // a repeat leaves the new code alone
    expect(await app.state()).toMatchObject({ credits: 8, pix: { credits: 15 } });
  });

  test("past ten packs, the newest one still comes first", async () => {
    const app = setup();
    for (let time = 0; time < 12; time++) {
      await app.paid(1);
      app.db.run("UPDATE orders SET paid_at = ? WHERE rowid = (SELECT MAX(rowid) FROM orders)", [1000 + time]);
      app.db.run("DELETE FROM usage_limits");
    }
    const { orders, credits } = await app.state();
    expect([orders.length, orders[0].paidAt, credits]).toEqual([10, 1011, 12]);
  });

  test("a wrong amount or wallet credits nothing", async () => {
    const app = setup();
    await app.buy(7);
    const [order] = app.orders();
    expect(await app.webhook(order, undefined, { amount: 200 })).toBe("ignored");
    expect(
      await app.webhook(order, undefined, { metadata: { app: "holocard", orderId: order.id, cardId: "outra" } }),
    ).toBe("ignored");
    expect((await app.state()).credits).toBe(0);
  });

  test("a refund takes only the unused credits of that pack", async () => {
    const app = setup();
    await app.paid(7);
    const first = app.orders()[0];
    const image = await app.make();
    await app.paid(1);
    expect((await app.state()).credits).toBe(7);
    expect((await app.mcp("list_orders")).orders.find((row: Json) => row.id === first.id)).toMatchObject({
      credits: 7,
      images_used: 1,
    });
    expect(await app.mcp("refund_order", { id: first.id, confirm: true })).toEqual({ id: first.id, status: "refunded" });
    expect((await app.state()).credits).toBe(1);
    expect(await app.webhook(first, "transparent.refunded")).toBe("duplicate");
    expect(await app.webhook(first)).toBe("duplicate"); // a late "paid" does not undo it
    expect((await app.state()).credits).toBe(1);
    expect((await app.request(`/api/images/${image.id}`)).status).toBe(200);
    expect(await app.webhook(app.orders()[1], "transparent.lost")).toBe("refunded");
    expect((await app.state()).credits).toBe(0);
    expect((await app.ask()).status).toBe(402);
  });
});

describe("drawing", () => {
  test("one credit, one private picture, with the request checked before and the result after", async () => {
    const app = setup();
    await app.paid(1);
    const image = await app.make("uma capivara\nde gorro");
    expect(image).toMatchObject({ status: "done", prompt: "uma capivara de gorro" });
    expect(drawn).toHaveLength(1);
    expect(drawn[0]).toMatchObject({
      model: "image-model",
      aspect_ratio: "1:1",
      provider: { data_collection: "deny", zdr: true },
    });
    expect(drawn[0].prompt).toContain("uma capivara de gorro");
    expect(app.aiCalls).toHaveLength(2);
    expect((await app.state()).credits).toBe(0);
    const file = await app.request(`/api/images/${image.id}`);
    expect(file.headers.get("cache-control")).toContain("private");
    expect(await file.arrayBuffer()).toEqual(PHOTO);
    expect((await app.request(`/api/images/${image.id}`, undefined, { "x-wallet-key": "b".repeat(64) })).status).toBe(404);
    expect((await app.request(`/api/images/${image.id}`, undefined, {})).status).toBe(401);
    expect(events(app.db, "image_made").map((row) => JSON.parse(row.dims ?? ""))).toEqual([{ cost: 0.05 }]);
  });

  test("two requests for the last credit make one picture", async () => {
    const app = setup();
    await app.paid(1);
    const answers = await Promise.all([app.ask(), app.ask(), app.ask()]);
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
    expect(app.jobs).toHaveLength(1);
    expect((await app.state()).credits).toBe(0);
  });

  test("the same request sent again, or the same job run twice, costs one credit and one call", async () => {
    const app = setup();
    await app.paid(7);
    const id = crypto.randomUUID();
    expect((await app.ask("um tucano", id)).status).toBe(200);
    expect((await app.ask("um tucano", id)).status).toBe(200);
    expect((await app.ask("outro tucano")).status).toBe(409); // one at a time
    expect(app.jobs).toEqual([id]);
    const job = new (ImageJob as Json)({}, app.env);
    const step = { do: (_name: string, _config: Json, run: () => Promise<void>) => run() };
    await Promise.all([job.run({ payload: { id } }, step), job.run({ payload: { id } }, step)]);
    await job.run({ payload: { id } }, step);
    expect(drawn).toHaveLength(1);
    expect((await app.state()).credits).toBe(6);
  });

  test("every failure gives the credit back and says why", async () => {
    const app = setup();
    await app.paid(1);
    for (const [answer, error] of [
      [() => new Response("no balance", { status: 402 }), "account"],
      [() => Promise.reject(new DOMException("slow", "TimeoutError")), "down"],
      [() => new Response("broken", { status: 502 }), "down"],
      [() => new Response("refused", { status: 400 }), "down"],
      [() => new Response("slow", { status: 408 }), "down"],
      [() => new Response("no such model", { status: 404 }), "account"],
      [() => new Response("in flight", { status: 402, headers: { "retry-after": "5" } }), "down"],
      [refusal(402, { limit_source: "openrouter_in_flight_budget" }), "down"],
      [refusal(402, { limit_source: "openrouter_credits" }), "account"],
      [refusal(403, { limit_source: "openrouter_key_limit" }), "account"],
      [refusal(403, { error_type: "permission_denied" }), "down"],
      [refusal(403, { limit_source: "openrouter_key_limit" }, 200), "account"],
      [() => Response.json({ data: [] }), "failed"],
      [() => Response.json({ data: [{ b64_json: "R0lGODlh" }] }), "failed"], // a GIF
    ] as Array<[typeof model, string]>) {
      model = answer;
      expect(await app.make()).toMatchObject({ status: "failed", error });
      expect((await app.state()).credits).toBe(1);
    }
    app.env.CARDS.put = () => Promise.reject(new Error("R2 down"));
    model = () => Response.json({ data: [{ b64_json: JPEG }] });
    expect(await app.make()).toMatchObject({ status: "failed", error: "failed" });
    app.env.IMAGE_JOBS.create = () => Promise.reject(new Error("no workflow"));
    expect((await app.ask()).status).toBe(503);
    expect((await app.state()).credits).toBe(1);
  });

  test("a PNG or a WebP is kept as it is", async () => {
    const app = setup();
    await app.paid(7);
    for (const [type, start] of [["image/png", "\x89PNG\r\n\x1a\n1234"], ["image/webp", "RIFF1234WEBPVP8 "]]) {
      model = () => Response.json({ data: [{ b64_json: Buffer.from(start as string, "latin1").toString("base64") }] });
      const { id, status } = await app.make();
      expect(status).toBe("done");
      expect((await app.request(`/api/images/${id}`)).headers.get("content-type")).toBe(type as string);
      expect(JSON.stringify(app.aiCalls.at(-1))).toContain(`data:${type};base64`);
    }
  });

  test("the owner erases a picture; nobody else can, and the credit stays used", async () => {
    const app = setup();
    await app.paid(1);
    const { id } = await app.make();
    const erase = (key: string) =>
      worker.fetch(new Request(`${origin}/api/images/${id}`, { method: "DELETE", headers: { "x-wallet-key": key } }), app.env);
    expect((await erase("b".repeat(64))).status).toBe(404);
    expect(app.objects.size).toBe(1);
    expect((await (await erase(KEY)).json()) as Json).toMatchObject({ credits: 0, images: [] });
    expect(app.objects.size).toBe(0);
    expect(app.db.query("SELECT prompt FROM ai_images").get()).toEqual({ prompt: null });
  });

  test("refused pictures give the credit back only three times in each pack", async () => {
    const app = setup({
      moderate: ({ input }) => ({
        response: { category: JSON.stringify(input.messages[1]).includes("image_url") ? "person" : "none" },
      }),
    });
    await app.paid(1);
    for (let time = 1; time < 4; time++) {
      expect(await app.make()).toMatchObject({ status: "failed", error: "image", refusals: time });
    }
    expect((await app.state()).credits).toBe(1);
    expect(await app.make()).toMatchObject({ status: "spent", error: "image" });
    expect((await app.state()).credits).toBe(0);
    expect((await app.ask()).status).toBe(402);
    expect(drawn).toHaveLength(4);
    await app.paid(1); // another pack starts again
    app.db.run("UPDATE ai_images SET created_at = 1");
    expect(await app.make()).toMatchObject({ status: "failed", error: "image" });
  });

  test("a job that died halfway gives the credit back, and cannot finish later", async () => {
    const app = setup();
    await app.paid(1);
    await app.ask();
    const id = app.jobs[0] as string;
    model = async () => {
      app.db.run("UPDATE ai_images SET updated_at = 0"); // long gone, as far as anyone knows
      expect(await app.state()).toMatchObject({ credits: 1, images: [{ id, status: "failed" }] });
      return Response.json({ data: [{ b64_json: JPEG }] });
    };
    await drawImage(app.env, id);
    expect(await app.state()).toMatchObject({ credits: 1, images: [{ status: "failed" }] });
    expect([...app.objects.keys()]).toEqual([]);

    await app.ask(); // never started
    app.db.run("UPDATE ai_images SET updated_at = 0 WHERE status = 'pending'");
    expect((await app.state()).credits).toBe(1);
    await drawImage(app.env, app.jobs[1] as string);
    expect(drawn).toHaveLength(1);
  });

  test("without the safety check nothing is drawn or charged", async () => {
    const app = setup({ moderate: () => Promise.reject(new Error("AI down")) });
    await app.paid(1);
    expect(await app.make()).toMatchObject({ status: "failed", error: "check" });
    expect(drawn).toHaveLength(0);
    expect((await app.state()).credits).toBe(1);
  });

  test("refused requests and pictures return the credit, up to a daily limit", async () => {
    let refuse = "text";
    const app = setup({
      moderate: ({ input }) => {
        const image = JSON.stringify(input.messages[1]).includes("image_url");
        return { response: { category: image === (refuse === "image") ? "person" : "none" } };
      },
    });
    await app.paid(1);
    expect(await app.make()).toMatchObject({ status: "failed", error: "text" });
    expect(drawn).toHaveLength(0);
    refuse = "image";
    for (let time = 1; time < 4; time++) expect(await app.make()).toMatchObject({ status: "failed", error: "image" });
    refuse = "text";
    await app.make();
    expect(app.objects.size).toBe(0);
    expect((await app.ask()).status).toBe(429);
    expect((await app.state()).credits).toBe(1);
  });

  test("the extra categories exist only for AI pictures", async () => {
    const app = setup({ moderate: () => ({ response: { category: "brand" } }) });
    const { moderate } = await import("../src/worker/ai");
    expect(await moderate(app.env, { text: "oi", aiImage: true })).toEqual({ blocked: "brand" });
    expect(await moderate(app.env, { text: "oi" })).toBe("unavailable");
    const rule = (call: Json) => call.input.messages[0].content as string;
    expect(rule(app.aiCalls[0])).toContain("politicians");
    expect(rule(app.aiCalls[1])).not.toContain("politicians");
  });
});

describe("limits", () => {
  test("at the daily cap nothing is sold or drawn, and the credit stays", async () => {
    const app = setup();
    app.env.DAILY_IMAGE_LIMIT = "1" as never;
    await app.paid(7);
    await app.make();
    expect(await app.state()).toMatchObject({ pause: "cap", credits: 6 });
    expect((await app.ask()).status).toBe(503);
    const refused = await app.buy(7);
    expect(refused.status).toBe(503);
    expect(((await refused.json()) as Json).error).toContain("Nada foi cobrado");
    expect(charges).toHaveLength(1);
    expect(drawn).toHaveLength(1);
  });

  test("two jobs racing for the last call of the day make one", async () => {
    const app = setup();
    await app.paid(1);
    await app.paid(1, "b".repeat(64));
    await app.ask();
    await app.ask(undefined, undefined, "b".repeat(64));
    app.env.DAILY_IMAGE_LIMIT = "1" as never;
    await Promise.all(app.jobs.map((id) => drawImage(app.env, id)));
    expect(drawn).toHaveLength(1);
    expect((await app.state()).credits + (await app.state("b".repeat(64))).credits).toBe(1);
  });

  test("three outages in a row stop the sales for a while, also with refused requests in between", async () => {
    const app = setup({
      moderate: ({ input }) => ({
        response: { category: JSON.stringify(input.messages[1]).includes("proibido") ? "hate" : "none" },
      }),
    });
    await app.paid(1);
    model = () => new Response("busy", { status: 503 });
    for (let time = 0; time < 3; time++) {
      expect((await app.state()).pause).toBeNull();
      expect((await app.make("algo proibido")).error).toBe("text");
      expect((await app.make()).error).toBe("down");
    }
    expect((await app.state()).pause).toBe("down");
    expect((await app.buy(7)).status).toBe(503);
    expect((await app.make("algo proibido")).error).toBe("text");
    expect((await app.state()).pause).toBe("down");
    app.db.run("UPDATE ai_images SET updated_at = updated_at - 1800001");
    expect((await app.state()).pause).toBeNull();
  });

  test("a refused key or balance stops the sales until a picture is made or the owner says so", async () => {
    const app = setup({
      moderate: ({ input }) => ({
        response: { category: JSON.stringify(input.messages[1]).includes("proibido") ? "hate" : "none" },
      }),
    });
    const alerts = () => app.db.query("SELECT content FROM messages WHERE room = 'pagamentos'").all().length;
    await app.paid(7);
    model = () => new Response("no money", { status: 402 });
    expect((await app.make()).error).toBe("account");
    await app.make();
    expect(alerts()).toBe(1);
    await app.make("algo proibido");
    model = () => new Response("busy", { status: 503 });
    for (let time = 0; time < 3; time++) await app.make();
    const DAYS = 3 * 24 * 60 * 60 * 1000;
    app.db.run("UPDATE ai_images SET updated_at = updated_at - ?1, created_at = created_at - ?1", [DAYS]);
    expect((await app.state()).pause).toBe("down");
    expect((await app.buy(1)).status).toBe(503);
    model = () => Response.json({ data: [{ b64_json: JPEG }] }); // who has credits can still try
    expect((await app.make()).status).toBe("done");
    expect((await app.state()).pause).toBeNull();

    model = () => new Response("bad key", { status: 401 });
    await app.make();
    expect([alerts(), (await app.state()).pause]).toEqual([2, "down"]);
    expect(await app.mcp("resume_image_sales")).toEqual({ resumed: true, pause: null });
    expect((await app.buy(1)).status).toBe(200);
    await app.make(); // it was not fixed
    expect([alerts(), (await app.state()).pause]).toEqual([3, "down"]);
  });

  test("a prompt that the provider flags stops nobody else, and the person hears why", async () => {
    const app = setup();
    await app.paid(1);
    for (const answer of [
      refusal(403, { reasons: ["violence"], flagged_input: "x", provider_name: "x" }),
      refusal(403, { patterns: ["x"] }),
      refusal(403, { error_type: "content_policy_violation" }),
      refusal(403, { error_type: "refusal" }, 200),
    ]) {
      model = answer;
      expect(await app.make()).toMatchObject({ status: "failed", error: "text" });
      expect(await app.state()).toMatchObject({ pause: null, credits: 1 });
    }
    expect(app.db.query("SELECT * FROM messages").all()).toEqual([]);
  });

  test("a spent key limit stops the sales at once and tells the owner; bad moments take three", async () => {
    for (const answer of [refusal(403, { limit_source: "openrouter_key_limit" }), () => new Response("gone", { status: 404 })]) {
      const app = setup();
      await app.paid(1);
      model = answer;
      await app.make();
      expect((await app.state()).pause).toBe("down");
      expect(app.db.query("SELECT * FROM messages WHERE room = 'pagamentos'").all()).toHaveLength(1);
    }
    for (const status of [400, 408, 500]) {
      const app = setup();
      await app.paid(1);
      model = () => new Response("x", { status });
      for (const pause of [null, null, "down"]) {
        await app.make();
        expect((await app.state()).pause).toBe(pause);
      }
      expect(app.db.query("SELECT * FROM messages").all()).toEqual([]);
    }
  });

  test("failed tries never hide a finished picture", async () => {
    const app = setup();
    await app.paid(1);
    const { id } = await app.make();
    const insert = (status: string, age: number) =>
      app.db.run(
        "INSERT INTO ai_images SELECT lower(hex(randomblob(8))), order_id, 'x', ?, NULL, created_at + ?, 0 FROM ai_images WHERE id = ?",
        [status, age, id],
      );
    for (let index = 1; index <= 70; index++) insert(index % 2 ? "failed" : "done", index);
    insert("failed", -25 * 60 * 60 * 1000); // old failures have nothing left to say
    const { images } = await app.state();
    expect(images).toHaveLength(71);
    expect(images.at(-1).id).toBe(id);
  });

  test("nothing is sold while the safety check is out or used up for the day", async () => {
    let answer: () => unknown = () => Promise.reject(new Error("AI down"));
    const app = setup({ moderate: () => answer() as never });
    const { moderate } = await import("../src/worker/ai");
    const { track } = await import("../src/worker/track");
    const outage = async () => {
      for (let time = 0; time < 3; time++) {
        expect((await app.state()).pause).toBeNull();
        expect(await moderate(app.env, { text: "oi" })).toBe("unavailable");
        await track(app.env, "moderation_unavailable", { dims: { stage: "create" } });
      }
      expect((await app.state()).pause).toBe("down");
      expect((await app.buy(1)).status).toBe(503);
    };
    for (const category of ["none", "hate"]) {
      await outage();
      answer = () => ({ response: { category } });
      await Bun.sleep(2);
      await moderate(app.env, { text: "oi" }); // approved or refused, it answers again
      await Bun.sleep(2);
      expect((await app.state()).pause).toBeNull();
      await moderate(app.env, { text: "oi" });
      answer = () => Promise.reject(new Error("AI down"));
    }
    expect(events(app.db, "moderation_answered")).toHaveLength(2); // not one for each check
    app.env.DAILY_MODERATION_LIMIT = "5" as never;
    app.db.run("UPDATE usage_limits SET count = 4 WHERE identity_hash = 'global:moderation'");
    expect((await app.state()).pause).toBe("cap");
    const refused = await app.buy(1);
    expect(((await refused.json()) as Json).error).toContain("Volte amanhã");
    expect(charges).toHaveLength(0);
  });

  test("with only the sales off, what was paid for still works", async () => {
    const app = setup();
    await app.paid(7);
    await app.buy(1);
    app.env.AI_IMAGES = "no-sales" as never;
    expect((await (await app.request("/api/pix")).json()) as Json).toMatchObject({ imageSales: false });
    expect((await app.state()).pause).toBe("closed");
    expect((await app.buy(1)).status).toBe(503);
    expect((await app.make()).status).toBe("done");
    expect(await app.webhook(app.orders()[1])).toBe("paid");
    expect((await app.state()).credits).toBe(7);
    expect(await (await app.request("/reembolso")).text()).toContain("feitas por IA");
  });
});

test("after 30 days the file and the request go, the used credit stays used", async () => {
  const app = setup();
  await app.paid(1);
  const { id } = await app.make();
  await eraseOldImages(app.env);
  expect(app.objects.size).toBe(1);
  app.db.run("UPDATE ai_images SET created_at = created_at - ?", [31 * 24 * 60 * 60 * 1000]);
  await worker.scheduled({} as ScheduledController, app.env);
  expect(app.objects.size).toBe(0);
  expect(app.db.query("SELECT prompt FROM ai_images").get()).toEqual({ prompt: null });
  expect(await app.state()).toMatchObject({ credits: 0, images: [] });
  expect((await app.request(`/api/images/${id}`)).status).toBe(404);
});

describe("switched off", () => {
  test("by default, and without any one of its three switches", async () => {
    const config = await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text();
    expect(config).toContain('"AI_IMAGES": "off"');
    for (const off of [{ AI_IMAGES: "off" }, { OPENROUTER_API_KEY: undefined }, { ABACATEPAY_API_KEY: undefined }]) {
      const app = setup();
      Object.assign(app.env, off);
      expect((await app.request("/api/images")).status).toBe(404);
      expect((await app.buy(1)).status).toBe(404);
      expect((await app.ask()).status).toBe(404);
      expect((await (await app.request("/api/pix")).json()) as Json).not.toHaveProperty("imagePacks");
      expect(charges).toHaveLength(0);
    }
  });

  test("the legal pages only speak of it while it is on, and a paid pack still arrives", async () => {
    const app = setup();
    await app.buy(7);
    for (const path of ["/termos", "/privacidade", "/reembolso"]) {
      app.env.AI_IMAGES = "on" as never;
      expect(await (await app.request(path)).text()).toContain("feitas por IA");
      app.env.AI_IMAGES = "off";
      expect(await (await app.request(path)).text()).not.toContain("feitas por IA");
    }
    expect(await (await app.request("/termos")).text()).toContain("não tem taxa nem extras pagos.");
    expect(await app.webhook(app.orders()[0])).toBe("paid");
    app.env.AI_IMAGES = "on" as never;
    expect((await app.state()).credits).toBe(7);
  });

  test("the extras of a card are sold as before, even without migration 0008", async () => {
    const app = setup();
    app.env.AI_IMAGES = "off";
    app.db.run("ALTER TABLE orders DROP COLUMN credits");
    app.db.run("DROP TABLE ai_images");
    const card = await createCard(app.env, { prompt: "Um abraço para todos", consent: true, photo: PHOTO, origin });
    expect((await app.request(`/api/cards/${card.id}/pix`, {}, { "x-edit-token": card.editToken })).status).toBe(200);
    expect(charges[0]).toMatchObject({ amount: 990, description: "Holocard: extras de um cartão" });
    expect(await app.webhook(app.orders()[0])).toBe("paid");
    expect(((await (await app.request(`/api/cards/${card.id}`)).json()) as Json).card.paid).toBe(true);
    expect(await app.webhook(app.orders()[0], "transparent.refunded")).toBe("refunded");
  });
});
