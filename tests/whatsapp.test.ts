import { afterAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { createHmac } from "node:crypto";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");
const { deleteCard } = await import("../src/worker/cards");
const { OPT_OUT, TEXTS } = await import("../src/worker/whatsapp");

const SECRET = "webhook-secret";
const ANA = "+5511999990001";
const BIA = "+5511999990002";
const CAPTION = "Vó, feliz aniversário! Um beijo enorme da família.";
const API = "https://api.tyxter.com";

/** A pretend Tyxter: keeps the messages it delivered and records every call. */
function setup(ai: Parameters<typeof createEnv>[0] = {}) {
  const app = createEnv(ai);
  Object.assign(app.env, {
    TYXTER_API_KEY: "tyxter-key",
    TYXTER_WEBHOOK_SECRET: SECRET,
    WHATSAPP_HASH_SECRET: "hash-secret",
  });
  const calls: Array<{ method: string; url: string; key: string | null; redirect?: string; idempotency: string | null }> = [];
  // biome-ignore lint/suspicious/noExplicitAny: each reply has its own shape.
  const sent: any[] = [];
  const stored = new Map<string, unknown>();
  const tyxter = { downloadUrl: `${API}/v1/media/blobs/token`, photo: () => new Response(PHOTO), refuse: false, hang: "" };
  // Runs at each request: for things that happen while a card is being made, or failures.
  const hook: { on?: (method: string, url: string) => Promise<Response | void> } = {};
  globalThis.fetch = (async (input: string | URL, init: RequestInit = {}) => {
    const url = String(input);
    const method = init.method ?? "GET";
    calls.push({ method, url, key: new Headers(init.headers).get("authorization"), redirect: init.redirect, idempotency: new Headers(init.headers).get("idempotency-key") });
    if (tyxter.hang && url.includes(tyxter.hang)) {
      await new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    }
    const special = await hook.on?.(method, url);
    if (special) return special;
    if (method === "POST" && url === `${API}/v1/messages`) {
      if (tyxter.refuse) return Response.json({ error: { code: "contact_opted_out" } }, { status: 400 });
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ id: "msg_out" }, { status: 202 });
    }
    if (method === "DELETE") return Response.json({ deleted: true });
    if (url.endsWith("/download-url")) return Response.json({ download_url: tyxter.downloadUrl });
    if (url.startsWith(`${API}/v1/messages/`)) return Response.json({ media: stored.get(url.split("/").at(-1) ?? "") ?? null });
    if (url === tyxter.downloadUrl) return tyxter.photo();
    throw new Error("unexpected request");
  }) as unknown as typeof fetch;

  async function post(body: string, headers: Record<string, string> = {}) {
    const pending: Array<Promise<unknown>> = [];
    const timestamp = headers["tyxter-webhook-timestamp"] ?? String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", SECRET).update(`${timestamp}.${body}`).digest("hex");
    const response = await worker.fetch(
      new Request("https://holocard.test/api/whatsapp", {
        method: "POST",
        body,
        headers: { "tyxter-webhook-timestamp": timestamp, "tyxter-webhook-signature": signature, ...headers },
      }),
      app.env,
      { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} } as unknown as ExecutionContext,
    );
    await Promise.all(pending);
    return response;
  }

  let count = 0;
  function envelope(from: string, content: Record<string, unknown>, sender = {}) {
    const message_id = `msg_${++count}`;
    if (content.media) stored.set(message_id, content.media);
    return JSON.stringify({
      id: `evt_${count}`,
      type: "message.received",
      created_at: new Date().toISOString(),
      data: {
        message_id,
        status: "received",
        channel: "whatsapp",
        sender: { type: "phone_e164", id: from, profile_name: "Ana", whatsapp_user_id: null, ...sender },
        recipient: { type: "whatsapp_phone_number", id: "pn_holocard" },
        content,
      },
    });
  }
  const photo = (media = {}) => ({
    type: "media",
    media: { asset_id: "mda_1", kind: "image", mime_type: "image/jpeg", status: "consumed", caption: CAPTION, ...media },
  });
  const tap = (id: string) => ({ type: "interactive", interactive: { type: "button_reply", button_reply: { id } } });
  const say = (body: string) => ({ type: "text", text: { body } });
  const textOf = (message = sent.at(-1)) => message?.message.text?.body ?? message?.message.interactive.body.text;
  const button = () => sent.at(-1).message.interactive.action.buttons[0].reply as { id: string; title: string };
  const receive = (from: string, content: Record<string, unknown>) => post(envelope(from, content));
  async function makeCard(from = ANA) {
    await receive(from, photo());
    await receive(from, tap(button().id));
  }
  const cards = () => app.db.query("SELECT id, slug FROM cards ORDER BY created_at").all() as Array<{ id: string; slug: string }>;
  const steps = () => events(app.db, "whatsapp").map(({ dims }) => JSON.parse(dims ?? "{}").step);
  return { ...app, hook, tyxter, calls, sent, post, envelope, photo, tap, say, textOf, button, receive, makeCard, cards, steps };
}

const realFetch = globalThis.fetch;
const realError = console.error;
let logged = "";
beforeEach(() => {
  logged = "";
  console.error = (...parts: unknown[]) => void (logged += `${parts.join(" ")}\n`);
});
afterAll(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

describe("webhook door", () => {
  test("does not exist without every secret", async () => {
    for (const name of ["TYXTER_API_KEY", "TYXTER_WEBHOOK_SECRET", "WHATSAPP_HASH_SECRET"]) {
      const app = setup();
      delete (app.env as unknown as Record<string, unknown>)[name];
      expect((await app.receive(ANA, app.photo())).status).toBe(404);
      expect(app.calls).toEqual([]);
    }
  });

  test("refuses a bad, missing or old signature", async () => {
    const app = setup();
    const body = app.envelope(ANA, app.photo());
    const old = String(Math.floor(Date.now() / 1000) - 301);
    const ahead = String(Math.floor(Date.now() / 1000) + 400);
    for (const headers of [
      { "tyxter-webhook-signature": "0".repeat(64) },
      { "tyxter-webhook-signature": "" },
      { "tyxter-webhook-timestamp": old },
      { "tyxter-webhook-timestamp": ahead },
      { "tyxter-webhook-timestamp": "" },
      { "tyxter-webhook-timestamp": "agora" },
    ]) {
      expect((await app.post(body, headers as unknown as Record<string, string>)).status).toBe(401);
    }
    expect(app.db.query("SELECT * FROM whatsapp_messages").all()).toEqual([]);
    expect(app.calls).toEqual([]);
  });

  test("accepts and ignores other events, broken bodies and messages older than a day", async () => {
    const app = setup();
    const late = JSON.parse(app.envelope(ANA, app.photo()));
    late.occurred_at = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    for (const body of ['{"type":"webhook.test"}', "not json", JSON.stringify(late)]) {
      expect((await app.post(body)).status).toBe(200);
    }
    expect(app.calls).toEqual([]);
  });

  test("a missing migration breaks the webhook, not the site or the daily cleanup", async () => {
    const app = setup();
    for (const table of ["messages", "pending", "cards"]) app.db.run(`DROP TABLE whatsapp_${table}`);
    expect((await app.receive(ANA, app.photo())).status).toBe(500);
    const context = { waitUntil: () => undefined } as unknown as ExecutionContext;
    expect((await worker.fetch(new Request("https://holocard.test/"), app.env, context)).status).toBe(200);
    await worker.scheduled({} as ScheduledController, app.env);
  });
});

describe("creating a card", () => {
  test("asks first, then publishes after the tap", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    expect(app.calls.map(({ method, url }) => `${method} ${url}`)).toEqual([`POST ${API}/v1/messages`]);
    expect(app.cards()).toEqual([]);
    expect(app.sent[0].recipient).toEqual({ type: "phone_e164", id: ANA });
    expect(app.sent[0].sender).toEqual({ type: "whatsapp_phone_number", id: "pn_holocard" });
    expect(app.textOf()).toContain("Sou maior de 18 e posso publicar");
    expect(app.textOf()).toContain("link aberto");
    expect(app.textOf()).toContain("APAGAR");
    expect(app.button().title.length).toBeLessThanOrEqual(20);

    await app.receive(ANA, app.tap(app.button().id));
    expect(app.textOf()).toContain(`https://holocard.test/${app.cards()[0]?.slug}`);
    expect(events(app.db, "card_created")[0]?.dims).toBe('{"from":"whatsapp"}');
    expect(app.steps()).toEqual(["confirm_asked", "confirmed", "link_sent"]);
    expect(app.calls.at(-1)).toMatchObject({ method: "DELETE", url: `${API}/v1/media/mda_1` });
    const bytes = app.calls.find(({ url }) => url === app.tyxter.downloadUrl);
    expect(bytes).toMatchObject({ key: null, redirect: "manual" });
  });

  test("keeps no phone number or caption outside the card, not even in logs", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    app.tyxter.refuse = true;
    await app.receive(ANA, app.photo());
    app.tyxter.refuse = false;
    const tables = app.db.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>;
    const dump = () => JSON.stringify(tables.map(({ name }) => [name, app.db.query(`SELECT * FROM ${name}`).all()]));
    expect(logged).toContain("contact_opted_out");
    expect(dump() + logged).not.toContain(CAPTION);
    await app.makeCard();
    expect(dump() + logged).not.toContain(ANA.slice(1));
  });

  test("a repeated delivery does nothing, even at the same time", async () => {
    const app = setup();
    const photo = app.envelope(ANA, app.photo());
    await Promise.all([app.post(photo), app.post(photo)]);
    expect(app.sent).toHaveLength(1);
    const tap = app.envelope(ANA, app.tap(app.button().id));
    await Promise.all([app.post(tap), app.post(tap)]);
    expect((await app.post(tap)).status).toBe(200);
    expect(app.sent).toHaveLength(2);
    expect(app.cards()).toHaveLength(1);
  });

  test("two taps on the same button make one card", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    await Promise.all([app.receive(ANA, app.tap(id)), app.receive(ANA, app.tap(id))]);
    expect(app.cards()).toHaveLength(1);
    expect(app.aiCalls).toHaveLength(2); // one text and one check: nothing paid twice
  });

  test("only the sender of the photo can confirm, and only for an hour", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    await app.receive(BIA, app.tap(id));
    expect(app.textOf()).toContain("já foi usado ou venceu");
    expect(app.cards()).toEqual([]);
    app.db.run("UPDATE whatsapp_pending SET expires_at = ?", [Date.now() - 1]);
    await app.receive(ANA, app.tap(id));
    expect(app.cards()).toEqual([]);
  });

  test("a photo its sender deleted is not published", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    app.db.run("UPDATE whatsapp_pending SET message_id = 'gone'");
    await app.receive(ANA, app.tap(id));
    expect(app.textOf()).toContain("Não consegui receber essa foto");
    expect(app.cards()).toEqual([]);
  });

  test("explains a missing caption, another format and a photo that did not arrive", async () => {
    const app = setup();
    await app.receive(ANA, app.photo({ caption: null }));
    expect(app.textOf()).toContain("Faltou a mensagem");
    await app.receive(ANA, app.photo({ mime_type: "image/png" }));
    expect(app.textOf()).toContain("JPG");
    await app.receive(ANA, app.photo({ kind: "video", mime_type: "video/mp4" }));
    expect(app.textOf()).toContain("JPG");
    await app.receive(ANA, app.photo({ status: "failed" }));
    expect(app.textOf()).toContain("Não consegui receber");
    expect(app.db.query("SELECT * FROM whatsapp_pending").all()).toEqual([]);
  });

  test("bytes that are not JPEG are refused whatever the label says", async () => {
    const app = setup();
    app.tyxter.photo = () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    await app.makeCard();
    expect(app.textOf()).toContain("JPG");
    expect(app.cards()).toEqual([]);
    expect(app.aiCalls).toEqual([]);
  });

  test("a photo refused by moderation is not published and is deleted from Tyxter", async () => {
    const app = setup({ moderate: () => ({ response: { category: "hate" } }) });
    await app.makeCard();
    expect(app.textOf()).toContain("Não podemos publicar");
    expect(app.cards()).toEqual([]);
    expect(app.calls.at(-1)?.method).toBe("DELETE");
  });

  test("downloads only from the documented address, without following redirects", async () => {
    for (const address of [
      "https://evil.test/v1/media/blobs/token",
      "http://api.tyxter.com/v1/media/blobs/token",
      "https://api.tyxter.com@evil.test/v1/media/blobs/token",
      "https://api.tyxter.com/v1/messages",
      "nonsense",
    ]) {
      const app = setup();
      app.tyxter.downloadUrl = address;
      await app.makeCard();
      // Every request went out with the key, so none was for the address above.
      expect(app.calls.every(({ key }) => key === "Bearer tyxter-key")).toBe(true);
      expect(app.textOf()).toContain("Nada foi publicado");
      expect(app.cards()).toEqual([]);
    }
    const app = setup();
    app.tyxter.photo = () => new Response(null, { status: 302, headers: { location: "https://evil.test/a.jpg" } });
    await app.makeCard();
    expect(app.calls.some(({ url }) => url.includes("evil"))).toBe(false);
    expect(app.cards()).toEqual([]);
  });

  test("slow models still end in a reply before the Worker is stopped at 30 seconds", async () => {
    const never = () => new Promise(() => undefined) as never;
    const app = setup({ write: never, moderate: never });
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    jest.useFakeTimers();
    try {
      const work = app.receive(ANA, app.tap(id));
      for (let second = 0; second < 25; second++) {
        for (let turn = 0; turn < 100; turn++) await Promise.resolve();
        jest.advanceTimersByTime(1_000);
      }
      await work;
    } finally {
      jest.useRealTimers();
    }
    expect(app.textOf()).toContain("Nada foi publicado");
    expect(app.cards()).toEqual([]);
  });

  test("a photo above the size cap stops while it is downloading", async () => {
    const app = setup();
    const chunk = 1024 * 1024;
    let served = 0;
    let cancelled = false;
    app.tyxter.photo = () =>
      new Response(
        new ReadableStream({
          pull(controller) {
            const bytes = new Uint8Array(chunk);
            if (served === 0) bytes.set(new Uint8Array(PHOTO)); // a real JPEG start
            served += chunk;
            controller.enqueue(bytes);
            if (served === 50 * chunk) controller.close();
          },
          cancel() {
            cancelled = true;
          },
        }),
      );
    await app.makeCard();
    expect(app.cards()).toEqual([]);
    expect(app.aiCalls).toEqual([]);
    expect(cancelled).toBe(true);
    expect(served).toBeLessThanOrEqual(11 * chunk);
  });

  test("gives up on a Tyxter that does not answer", async () => {
    const real = AbortSignal.timeout;
    const waits: number[] = [];
    AbortSignal.timeout = (ms) => {
      waits.push(ms);
      return real.call(AbortSignal, 5);
    };
    try {
      for (const hang of ["/v1/messages/", "/download-url", "/blobs/"]) {
        const app = setup();
        app.tyxter.hang = hang;
        await app.makeCard();
        expect(app.textOf()).toContain("Nada foi publicado");
        expect(app.cards()).toEqual([]);
      }
    } finally {
      AbortSignal.timeout = real;
    }
    expect(Math.max(...waits)).toBeLessThanOrEqual(5_000);
  });

  test("accepts captions from 8 to 800 letters", async () => {
    for (const [size, accepted] of [[7, false], [8, true], [800, true], [801, false]] as const) {
      const app = setup();
      await app.receive(ANA, app.photo({ caption: "a".repeat(size) }));
      expect(app.textOf().includes("Sou maior de 18")).toBe(accepted);
    }
  });

  test("the sender is kept as a hash that needs the secret", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const expected = createHmac("sha256", "hash-secret").update(ANA).digest("hex");
    expect(app.db.query("SELECT sender_hash FROM whatsapp_pending").get()).toEqual({ sender_hash: expected });
  });

  test("an album without captions gets one explanation, and none when one photo has it", async () => {
    const app = setup();
    await Promise.all(Array.from({ length: 30 }, () => app.receive(ANA, app.photo({ caption: null }))));
    expect(app.sent).toHaveLength(1);
    expect(app.db.query("SELECT count FROM usage_limits WHERE identity_hash LIKE 'wa:reply:%'").get()).toEqual({ count: 1 });
    await app.receive(BIA, app.photo());
    for (let index = 0; index < 5; index++) await app.receive(BIA, app.photo({ caption: null }));
    expect(app.sent).toHaveLength(2);
    expect(app.textOf()).toContain("Sou maior de 18");
  });

  test("a card whose link could not be delivered does not stay public", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    app.tyxter.refuse = true;
    await app.receive(ANA, app.tap(id));
    expect(app.cards()).toEqual([]);
    expect(app.objects.size).toBe(0);
    expect(app.db.query("SELECT count FROM usage_limits WHERE identity_hash LIKE 'wa:card:%'").get()).toEqual({ count: 0 });
    expect(app.calls.filter(({ method, url }) => method === "POST" && url.endsWith("/messages"))).toHaveLength(2);
  });

  test("someone whose number is hidden is sent to the site", async () => {
    const app = setup();
    await app.post(app.envelope("", app.photo(), { whatsapp_user_id: "BR.123" }));
    expect(app.sent[0].recipient).toEqual({ type: "whatsapp_user_id", id: "BR.123" });
    expect(app.textOf()).toContain("https://holocard.test");
  });
});

describe("failures in the middle", () => {
  const breakOnce = (app: ReturnType<typeof setup>, sql: string) => {
    const prepare = app.env.DB.prepare.bind(app.env.DB);
    let broken = false;
    app.env.DB.prepare = ((query: string) => {
      if (!broken && query.includes(sql)) {
        broken = true;
        throw new Error("D1 is down");
      }
      return prepare(query);
    }) as typeof prepare;
  };

  test("a database error before the claim is delivered again, without losing count", async () => {
    for (const sql of ["INTO usage_limits", "INTO whatsapp_messages"]) {
      const app = setup();
      const body = app.envelope(ANA, app.photo({ caption: null }));
      breakOnce(app, sql);
      expect((await app.post(body)).status).toBe(500);
      expect((await app.post(body)).status).toBe(200);
      expect(app.sent).toHaveLength(1);
      expect(app.db.query("SELECT count FROM usage_limits WHERE identity_hash = 'wa:total'").get()).toEqual({ count: 1 });
    }
  });

  test("a database error after the claim tells the person and makes no card", async () => {
    const app = setup();
    breakOnce(app, "INTO whatsapp_pending");
    await app.receive(ANA, app.photo());
    expect(app.textOf()).toContain("Nada foi publicado");
    await app.receive(ANA, app.photo());
    breakOnce(app, "UPDATE whatsapp_pending");
    await app.receive(ANA, app.tap(app.button().id));
    expect(app.textOf()).toContain("Nada foi publicado");
    expect(app.cards()).toEqual([]);
  });

  test("a card is never saved without its owner", async () => {
    const app = setup();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    app.db.run("CREATE TRIGGER broken BEFORE INSERT ON whatsapp_cards BEGIN SELECT RAISE(ABORT, 'no'); END");
    await app.receive(ANA, app.tap(id));
    expect(app.textOf()).toContain("Nada foi publicado");
    expect(app.cards()).toEqual([]);
    expect(app.objects.size).toBe(0);
  });

  test("the owner is already saved when the page is written", async () => {
    const app = setup();
    const put = app.env.CARDS.put.bind(app.env.CARDS);
    let owners = -1;
    app.env.CARDS.put = (async (key: string, value: string) => {
      if (key.endsWith("index.html")) owners = app.db.query("SELECT * FROM whatsapp_cards").all().length;
      return put(key, value);
    }) as unknown as typeof put;
    await app.makeCard();
    expect(owners).toBe(1);
  });

  test("a send that fails without an answer is tried once more with the same key", async () => {
    const app = setup();
    let failures = 1;
    app.hook.on = async (method) => {
      if (method === "POST" && failures-- > 0) return Response.json({}, { status: 503 });
    };
    await app.receive(ANA, app.photo());
    expect(app.sent).toHaveLength(1);
    const keys = app.calls.map(({ idempotency }) => idempotency);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe("holocard-msg_1");
    expect(keys[1]).toBe(keys[0] as string);
    failures = 9;
    await app.receive(BIA, app.photo());
    expect(app.calls).toHaveLength(4);
  });

  test("a card whose link failed later is deleted and not counted; other failures change nothing", async () => {
    const app = setup();
    await app.makeCard();
    const failed = (metadata: unknown) =>
      app.post(JSON.stringify({ type: "message.failed", data: { message_id: "msg_out", metadata } }));
    expect((await failed({})).status).toBe(200);
    expect((await failed({ card_id: "other" })).status).toBe(200);
    expect(app.cards()).toHaveLength(1);
    const { metadata } = app.sent.at(-1);
    await failed(metadata);
    expect((await failed(metadata)).status).toBe(200);
    expect(app.cards()).toEqual([]);
    expect(app.db.query("SELECT count FROM usage_limits WHERE identity_hash LIKE 'wa:card:%'").get()).toEqual({ count: 0 });
  });
});

describe("limits", () => {
  test("the fourth card of the day is refused, for that sender only", async () => {
    const app = setup();
    for (let index = 0; index < 4; index++) await app.makeCard();
    expect(app.cards()).toHaveLength(3);
    expect(app.textOf()).toContain("limite de 3 cartões");
    await app.makeCard(BIA);
    expect(app.cards()).toHaveLength(4);
  });

  test("a failure on our side gives the card back", async () => {
    let down = true;
    const app = setup({
      moderate: () => {
        if (down) throw new Error("offline");
        return { response: { category: "none" } };
      },
    });
    for (let index = 0; index < 4; index++) await app.makeCard();
    expect(app.textOf()).toContain("Nada foi publicado");
    down = false;
    await app.makeCard();
    expect(app.cards()).toHaveLength(1);
  });

  test("at the daily ceiling the bot is silent and publishes nothing, but still deletes", async () => {
    const app = setup();
    app.env.WHATSAPP_DAILY_REPLIES = "3" as never;
    await app.makeCard();
    await app.receive(BIA, app.photo());
    await app.receive(BIA, app.tap(app.button().id));
    expect(app.sent).toHaveLength(3);
    expect(app.cards()).toHaveLength(1);
    await app.receive(ANA, app.say("apagar"));
    expect(app.sent).toHaveLength(3);
    expect(app.cards()).toEqual([]);
    expect(events(app.db, "limit_hit")).toHaveLength(2);
  });

  test("never sends more than the ceiling, even at once", async () => {
    const app = setup();
    app.env.WHATSAPP_DAILY_REPLIES = "2" as never;
    await Promise.all(Array.from({ length: 8 }, (_, index) => app.receive(`+551199999100${index}`, app.say("oi"))));
    expect(app.sent).toHaveLength(2);
  });

  test("one sender gets few instructions and cannot use up everyone's replies", async () => {
    const app = setup();
    for (let index = 0; index < 6; index++) await app.receive(ANA, app.say("oi"));
    expect(app.sent).toHaveLength(3);
    for (let index = 0; index < 25; index++) await app.receive(ANA, app.photo());
    expect(app.sent).toHaveLength(23);
  });
});

describe("APAGAR", () => {
  test("with a photo waiting, drops only the photo", async () => {
    const app = setup();
    await app.makeCard();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    await app.receive(ANA, app.say("APAGAR"));
    expect(app.textOf()).toContain("descartei a foto");
    await app.receive(ANA, app.tap(id));
    expect(app.textOf()).toContain("já foi usado");
    expect(app.cards()).toHaveLength(1);
    await app.receive(ANA, app.say("APAGAR"));
    expect(app.cards()).toEqual([]);
  });

  test("while a card is being made, stops that card and keeps the earlier one", async () => {
    const app = setup();
    await app.makeCard();
    const [first] = app.cards();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    app.hook.on = async (_, url) => {
      if (!url.includes("/blobs/")) return;
      app.hook.on = undefined;
      await app.receive(ANA, app.say("APAGAR"));
    };
    await app.receive(ANA, app.tap(id));
    expect(app.textOf()).toContain("descartei a foto");
    expect(app.cards()).toEqual([first as { id: string; slug: string }]);
    expect([...app.objects.keys()].every((key) => key.includes(first?.id ?? "?"))).toBe(true);
    expect(app.sent).toHaveLength(4);
    expect(app.db.query("SELECT count FROM usage_limits WHERE identity_hash LIKE 'wa:card:%'").get()).toEqual({ count: 1 });
  });

  test("while the page is being written, deletes the new card and sends no link to it", async () => {
    const app = setup();
    await app.makeCard();
    const [first] = app.cards();
    await app.receive(ANA, app.photo());
    const { id } = app.button();
    const put = app.env.CARDS.put.bind(app.env.CARDS);
    let done = false;
    app.env.CARDS.put = (async (key: string, value: string) => {
      if (key.endsWith("index.html") && !done) {
        done = true;
        await app.receive(ANA, app.say("APAGAR"));
      }
      return put(key, value);
    }) as unknown as typeof put;
    await app.receive(ANA, app.tap(id));
    expect(app.textOf()).toContain("apaguei seu último cartão");
    expect(app.cards()).toEqual([first as { id: string; slug: string }]);
    expect([...app.objects.keys()].every((key) => key.includes(first?.id ?? "?"))).toBe(true);
  });

  test("takes the newest card first", async () => {
    const app = setup();
    app.db.run("DROP INDEX whatsapp_cards_sender_idx"); // it would return the newest first by itself
    await app.makeCard();
    const [first] = app.cards();
    await app.makeCard();
    await app.receive(ANA, app.say("apagar"));
    expect(app.cards()).toEqual([first as { id: string; slug: string }]);
  });

  test("a card deleted elsewhere leaves no owner behind", async () => {
    const app = setup();
    await app.makeCard();
    await deleteCard(app.env, { id: app.cards()[0]?.id ?? "", origin: "https://holocard.test", ownerOverride: true });
    expect(app.db.query("SELECT * FROM whatsapp_cards").all()).toEqual([]);
    await app.receive(ANA, app.say("apagar"));
    expect(app.textOf()).toContain("Não achei nenhum cartão");
  });

  test("no bot text uses a word that opts the person out", () => {
    const words = Object.values(TEXTS).map((text) => (typeof text === "function" ? text("x") : text)).join(" ").toLowerCase();
    for (const word of OPT_OUT) expect(words.split(/[^\p{L}]+/u)).not.toContain(word);
  });

  test("deletes the sender's latest card and nobody else's", async () => {
    const app = setup();
    await app.makeCard(ANA);
    await app.makeCard(BIA);
    await app.receive(ANA, app.say(" Apagar. "));
    expect(app.textOf()).toContain("apaguei seu último cartão");
    expect(app.cards()).toHaveLength(1);
    expect(app.db.query("SELECT * FROM whatsapp_cards").all()).toHaveLength(1);
    await app.receive(ANA, app.say("APAGAR"));
    expect(app.textOf()).toContain("Não achei nenhum cartão");
    expect(app.cards()).toHaveLength(1);
  });

  test("does not answer the words that opt out", async () => {
    const app = setup();
    for (const word of ["CANCELAR", "parar", "Sair"]) await app.receive(ANA, app.say(word));
    expect(app.calls).toEqual([]);
  });
});

test("the daily cleanup forgets old messages, expired requests and counters", async () => {
  const app = setup();
  await app.receive(ANA, app.photo());
  app.db.run("UPDATE whatsapp_messages SET created_at = 0");
  app.db.run("UPDATE whatsapp_pending SET expires_at = 0");
  app.db.run("UPDATE usage_limits SET window_start = '2020-01-01'");
  app.db.run("INSERT INTO usage_limits VALUES ('global:ai', '2020-01-01', 1)");
  await worker.scheduled({} as ScheduledController, app.env);
  for (const table of ["whatsapp_messages", "whatsapp_pending"]) {
    expect(app.db.query(`SELECT * FROM ${table}`).all()).toEqual([]);
  }
  expect(app.db.query("SELECT identity_hash FROM usage_limits").all()).toEqual([{ identity_hash: "global:ai" }]);
});
