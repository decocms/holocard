import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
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
beforeEach(() => {
  charges = [];
  drawn = [];
  listed = [];
  model = () => Response.json({ data: [{ b64_json: JPEG }], usage: { cost: 0.05 } });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (url.startsWith("https://openrouter.ai/")) {
      drawn.push(body);
      return model();
    }
    if (url.includes("/list")) return Response.json({ data: listed });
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
  const request = async (path: string, body?: Json, headers: Record<string, string> = { "x-wallet": KEY }) => {
    const init = body === undefined ? { headers } : { method: "POST", headers, body: JSON.stringify(body) };
    const response = await worker.fetch(new Request(origin + path, init), app.env, context as unknown as ExecutionContext);
    await Promise.all(pending);
    return response;
  };
  const state = async (key = KEY) => (await (await request("/api/images", undefined, { "x-wallet": key })).json()) as Json;
  const buy = (images: number, key = KEY) => request("/api/images/pix", { images }, { "x-wallet": key });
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
    request("/api/images", { id, prompt }, { "x-wallet": key });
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
    expect((await app.request(`/api/images/${image.id}`, undefined, { "x-wallet": "b".repeat(64) })).status).toBe(404);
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
      [() => Promise.reject(new DOMException("slow", "TimeoutError")), "down"],
      [() => new Response("broken", { status: 502 }), "down"],
      [() => new Response("refused", { status: 400 }), "failed"],
      [() => Response.json({ data: [] }), "failed"],
      [() => Response.json({ data: [{ b64_json: "iVBORw0KGgo=" }] }), "failed"], // not a JPEG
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
    for (let time = 1; time < 5; time++) expect(await app.make()).toMatchObject({ status: "failed", error: "image" });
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

  test("nothing is sold while the provider is out, for a while", async () => {
    const app = setup();
    await app.paid(1);
    model = () => new Response("no money", { status: 402 });
    await app.make();
    expect((await app.state()).pause).toBe("down");
    expect((await app.buy(7)).status).toBe(503);
    app.db.run("UPDATE ai_images SET updated_at = updated_at - 1800001");
    expect((await app.buy(7)).status).toBe(200);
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
