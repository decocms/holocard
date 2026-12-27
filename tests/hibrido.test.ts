// Cartão híbrido: made before payment, seen only by its owner's device until a Pix of R$ 2,99.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import { HYBRID_PRICE_CENTS } from "../src/core/hibrido";
import { signPixWebhook } from "../src/worker/pix";
import { decodePng, encodePng, jpegSize } from "../src/worker/png";

const { default: worker } = await import("../src/worker/index");
const { drawHybrid, eraseUnpaidHybrids } = await import("../src/worker/hibrido");
const { createCard } = await import("../src/worker/cards");

// biome-ignore lint/suspicious/noExplicitAny: scripted answers.
type Json = any;
const origin = "https://holocard.test";
const SECRET = "s".repeat(32);
const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

/** The smallest JPEG the Worker reads the size of: SOI, then a baseline SOF0 with the size. */
function jpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0, 0xff, 0xd9]);
}

/** A picture, w by h, painted by a function of x and y (fractions). */
async function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number]) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b] = paint(x / width, y / height);
      data.set([r, g, b, 255], (y * width + x) * 4);
    }
  }
  return encodePng({ width, height, data });
}

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
let files: { mask: string; background: string; front: string };
beforeEach(async () => {
  files = {
    // White over the middle of the photo, cut by its bottom edge: one person, from the chest up.
    mask: b64(await png(150, 200, (x, y) => (x > 0.25 && x < 0.75 && y > 0.08 ? [255, 255, 255] : [0, 0, 0]))),
    background: b64(await png(150, 200, (_x, y) => [40, 90 + Math.round(y * 100), 160])),
    // Key green, with a heap of things along the bottom.
    front: b64(await png(150, 200, (_x, y) => (y > 0.85 ? [200, 60, 40] : [0, 255, 0]))),
  };
});

const READING = {
  photo: { faces_sharp: 3, face_light: 3 },
  who: [{ what: "person", where: "middle", box: [100, 350, 360, 650] }],
  leave_out: "nobody",
  held: "nothing",
  light: { from: "left", feel: "warm", hard: false },
  idea: "uma festa na praia",
  stage: "beach",
  medium: "gouache",
  ground_name: "sun",
  foil_name: "gold",
  palette: { ground: "#ffd23f", ink: "#0b2545", a: "#139a8c", b: "#e4572e", foil: "#c9a227" },
  far: "sea",
  middle: "sand",
  near: "shells",
};

function setup({ flag = "on", reading = READING as Json } = {}) {
  const app = createEnv();
  const jobs: string[] = [];
  const charges: Json[] = [];
  const openrouter: Json[] = [];
  Object.assign(app.env, {
    ABACATEPAY_API_KEY: "k",
    ABACATEPAY_WEBHOOK_SECRET: SECRET,
    SELLER_NAME: "Loja",
    SELLER_CNPJ: "cnpj",
    SELLER_CONTACT: "contato",
    OPENROUTER_API_KEY: "o",
    IMAGE_MODEL: "image-model",
    HYBRID: flag,
    HYBRID_READ_MODEL: "read-model",
    DAILY_HYBRID_LIMIT: "150",
    HYBRID_LIMITER: { limit: async () => ({ success: true }) },
    HYBRID_JOBS: { create: async ({ id }: { id: string }) => void jobs.push(id) },
  });
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : null;
    if (url.startsWith("https://openrouter.ai/")) {
      openrouter.push(body);
      if (url.endsWith("/chat/completions")) {
        return Response.json({ choices: [{ message: { content: JSON.stringify(reading) } }], usage: { cost: 0.002 } });
      }
      const which = body.prompt.startsWith("Make a segmentation matte") ? "mask" : body.prompt.startsWith("Objects on a flat") ? "front" : "background";
      return Response.json({ data: [{ b64_json: files[which] }], usage: { cost: 0.05 } });
    }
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

  const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
  const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(origin + path, init), app.env, context);
  const create = async ({ consent = "yes", photo = jpeg(600, 800), ip = "1.2.3.4", message = "Feliz aniversário, vó!" } = {}) => {
    const form = new FormData();
    form.set("photo", new File([photo as Uint8Array<ArrayBuffer>], "foto.jpg", { type: "image/jpeg" }));
    form.set("message", message);
    form.set("occasion", "aniversario");
    form.set("signature", "Lia");
    form.set("consent", consent);
    return call("/api/hibrido", { method: "POST", body: form, headers: { "cf-connecting-ip": ip } });
  };
  /** Makes one card and returns what the owner keeps. */
  const made = async () => {
    const response = await create();
    expect(response.status).toBe(201);
    const { card } = (await response.json()) as Json;
    const cookie = (response.headers.get("set-cookie") ?? "").split(";")[0] as string;
    return { card, cookie };
  };
  const orders = () => app.db.query("SELECT * FROM orders ORDER BY rowid").all() as Json[];
  const pay = async (order: Json) => {
    const raw = JSON.stringify({
      event: "transparent.completed",
      devMode: false,
      data: { transparent: { id: order.charge_id, amount: order.amount_cents, status: "PAID", metadata: { app: "holocard", orderId: order.id, cardId: order.card_id } } },
    });
    const response = await call("/api/pix/webhook", {
      method: "POST",
      headers: { "x-webhook-secret": SECRET, "x-webhook-signature": await signPixWebhook(raw) },
      body: raw,
    });
    expect(response.status).toBe(200);
  };
  return { ...app, jobs, charges, openrouter, call, create, made, orders, pay };
}

describe("png", () => {
  test("encodes and decodes the same pixels", async () => {
    const bytes = await png(7, 5, (x, y) => [Math.round(x * 255), Math.round(y * 255), 9]);
    const pixels = await decodePng(bytes);
    expect([pixels.width, pixels.height]).toEqual([7, 5]);
    expect(Array.from(pixels.data.slice(0, 4))).toEqual([0, 0, 9, 255]);
    expect(Array.from(pixels.data.slice((4 * 7 + 6) * 4, (4 * 7 + 6) * 4 + 4))).toEqual([Math.round((6 / 7) * 255), Math.round(0.8 * 255), 9, 255]);
  });

  test("refuses a picture too big to decode in a Worker", async () => {
    const bytes = await png(2, 2, () => [0, 0, 0]);
    const ihdr = new DataView(bytes.buffer, bytes.byteOffset);
    ihdr.setUint32(16, 20_000); // width, then height: 400 MP. The CRC is not checked.
    ihdr.setUint32(20, 20_000);
    await expect(decodePng(bytes)).rejects.toThrow("png size out of range");
  });

  test("reads the size of a JPEG", () => {
    expect(jpegSize(jpeg(600, 800))).toEqual({ width: 600, height: 800 });
    expect(jpegSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("cartão híbrido", () => {
  test("is off by default: no page, no API", async () => {
    const app = setup({ flag: "off" });
    expect((await app.create()).status).toBe(404);
    expect((await app.call("/api/hibrido/x")).status).toBe(404);
  });

  test("asks for consent and for a photo in a shape the model draws", async () => {
    const app = setup();
    expect((await app.create({ consent: "" })).status).toBe(400);
    expect((await app.create({ photo: jpeg(600, 1000) })).status).toBe(400); // 3:5
    expect((await app.create({ photo: new Uint8Array([1, 2, 3]) })).status).toBe(400);
    expect(app.openrouter).toHaveLength(0);
  });

  test("is made before any payment, and only its owner sees it", async () => {
    const app = setup();
    const { card, cookie } = await app.made();
    expect(cookie).toStartWith(`hco_${card.id.replaceAll("-", "")}=`);
    expect(app.jobs).toEqual([`${card.id}-1`]);
    await drawHybrid(app.env, card.id, origin);

    // Every call to OpenRouter: no training, no copy kept.
    expect(app.openrouter.length).toBe(4);
    for (const body of app.openrouter) expect(body.provider).toEqual({ data_collection: "deny", zdr: true });
    expect(app.objects.has(`cards/${card.id}/hy-mask.png`)).toBe(true);
    expect(app.objects.has(`cards/${card.id}/hy-front.png`)).toBe(true);
    expect(events(app.db, "unlock_generated")).toHaveLength(1);

    const slug = `/${card.slug}`;
    const stranger = await app.call(slug);
    const locked = await stranger.text();
    expect(locked).toContain("ainda não foi liberado");
    expect(locked).not.toContain("/media/");
    expect(locked).not.toContain("aniversário, vó");
    expect(locked).toContain(`${origin}/hibrido-trancado.jpg`);

    const owner = await app.call(slug, { headers: { cookie } });
    expect(owner.headers.get("cache-control")).toBe("private, no-store");
    const full = await owner.text();
    expect(full).toContain(`/media/${card.id}/photo`);
    expect(full).toContain("Feliz aniversário, vó!");
    expect(full).toContain("Liberar o link por R$ 2,99");
    expect(full).not.toContain("Mandar no WhatsApp"); // nothing to send before it opens

    for (const kind of ["photo", "mask", "background", "front", "frontFoil"]) {
      expect((await app.call(`/media/${card.id}/${kind}`)).status).toBe(404);
      const mine = await app.call(`/media/${card.id}/${kind}`, { headers: { cookie } });
      expect(mine.status).toBe(200);
      expect(mine.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await app.call(`/api/cards/${card.id}`)).status).toBe(404);
    expect((await app.call(`/denunciar/${card.id}`)).status).toBe(404);
    expect((await app.call(`/api/cards/${card.id}`, { headers: { "x-edit-token": card.editToken } })).status).toBe(200);
    expect((await app.call(`/api/hibrido/${card.id}`)).status).toBe(401);
    const status = (await (await app.call(`/api/hibrido/${card.id}`, { headers: { cookie } })).json()) as Json;
    expect(status).toMatchObject({ status: "done", paid: false, priceCents: 299 });
  });

  test("the owner's page keeps the card page's walls, and a cookie only comes from a real key", async () => {
    const app = setup();
    const { card, cookie } = await app.made();
    const owner = await app.call(`/${card.slug}`, { headers: { cookie } });
    expect(owner.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(owner.headers.get("x-frame-options")).toBe("SAMEORIGIN");

    const again = (headers: Record<string, string>) => app.call(`/api/cards/${card.id}/owner`, { method: "POST", headers });
    // A good cookie does not vouch for a wrong key in the header: that key would become the new cookie.
    expect((await again({ cookie, "x-edit-token": "wrong" })).status).toBe(401);
    const fresh = await again({ "x-edit-token": card.editToken });
    expect(fresh.status).toBe(200);
    expect(fresh.headers.get("set-cookie")).toContain(`=${card.editToken}; Path=/;`);
    expect(fresh.headers.get("set-cookie")).toContain("HttpOnly; SameSite=Lax; Secure");
  });

  test("a Pix of R$ 2,99 unlocks it for everyone", async () => {
    const app = setup();
    const { card, cookie } = await app.made();
    const pix = () => app.call(`/api/cards/${card.id}/pix`, { method: "POST", headers: { "x-edit-token": card.editToken } });
    expect((await pix()).status).toBe(409); // not drawn yet: nobody pays for what they have not seen
    await drawHybrid(app.env, card.id, origin);
    expect((await pix()).status).toBe(200);
    expect(app.charges[0].amount).toBe(HYBRID_PRICE_CENTS);
    expect(HYBRID_PRICE_CENTS).toBe(299);
    await app.pay(app.orders()[0]);
    expect(events(app.db, "unlock_paid")).toHaveLength(1);

    const page = await (await app.call(`/${card.slug}`)).text();
    expect(page).toContain(`/media/${card.id}/photo`);
    expect(page).toContain("Mandar no WhatsApp");
    expect(page).toContain("/hibrido?de=cartao");
    expect(page).not.toContain("Liberar o link");
    const photo = await app.call(`/media/${card.id}/photo`);
    expect(photo.status).toBe(200);
    expect(photo.headers.get("cache-control")).toBe("public, max-age=86400");
    expect((await app.call(`/api/cards/${card.id}`)).status).toBe(200);
    // The owner's device now gets the public page, from the cache like anyone.
    expect((await app.call(`/${card.slug}`, { headers: { cookie } })).headers.get("cache-control")).not.toBe("private, no-store");
  });

  test("a refused photo costs the reading only, says why, and cannot be retried", async () => {
    const app = setup({ reading: { ...READING, photo: { faces_sharp: 1, face_light: 3 } } });
    const { card, cookie } = await app.made();
    await drawHybrid(app.env, card.id, origin);
    expect(app.openrouter).toHaveLength(1);
    const status = (await (await app.call(`/api/hibrido/${card.id}`, { headers: { cookie } })).json()) as Json;
    expect(status.status).toBe("failed");
    expect(status.error).toContain("tremida");
    expect(status.canRetry).toBe(false);
    expect((await app.call(`/api/cards/${card.id}/pix`, { method: "POST", headers: { "x-edit-token": card.editToken } })).status).toBe(409);
  });

  test("runs once even when the job runs twice", async () => {
    const app = setup();
    const { card } = await app.made();
    await Promise.all([drawHybrid(app.env, card.id, origin), drawHybrid(app.env, card.id, origin)]);
    expect(app.openrouter).toHaveLength(4);
  });

  test("four drawings a day per address, and the per-minute limiter first", async () => {
    const app = setup();
    for (let index = 0; index < 4; index++) expect((await app.create()).status).toBe(201);
    expect((await app.create()).status).toBe(429);
    expect((await app.create({ ip: "5.6.7.8" })).status).toBe(201);
    app.env.HYBRID_LIMITER = { limit: async () => ({ success: false }) } as RateLimit;
    expect((await app.create({ ip: "9.9.9.9" })).status).toBe(429);
  });

  test("the daily cap for everyone", async () => {
    const app = setup();
    Object.assign(app.env, { DAILY_HYBRID_LIMIT: "1" });
    expect((await app.create()).status).toBe(201);
    expect((await app.create({ ip: "5.6.7.8" })).status).toBe(503);
  });

  test("stays a cartão híbrido, and no other card becomes one", async () => {
    const app = setup();
    const { card } = await app.made();
    const put = (id: string, token: string, manifest: Json) =>
      app.call(`/api/cards/${id}`, { method: "PUT", headers: { "x-edit-token": token, "content-type": "application/json" }, body: JSON.stringify({ manifest }) });
    const changed = (await (await put(card.id, card.editToken, { ...card.manifest, template: "aurora" })).json()) as Json;
    expect(changed.card.manifest.template).toBe("hibrido");

    const other = await createCard(app.env, { prompt: "Um abraço para todos", consent: true, photo: PHOTO, origin });
    const became = (await (await put(other.id, other.editToken, { ...other.manifest, template: "hibrido" })).json()) as Json;
    expect(became.card.manifest.template).toBe("aurora");
  });

  test("unpaid cards are erased after 7 days, paid ones stay", async () => {
    const app = setup();
    const unpaid = (await app.made()).card;
    const paid = (await app.made()).card;
    await drawHybrid(app.env, paid.id, origin);
    await app.call(`/api/cards/${paid.id}/pix`, { method: "POST", headers: { "x-edit-token": paid.editToken } });
    await app.pay(app.orders()[0]);
    app.db.run("UPDATE hybrids SET created_at = ?", [Date.now() - 8 * 86_400_000]);
    await eraseUnpaidHybrids(app.env, origin);
    expect(app.db.query("SELECT id FROM cards ORDER BY id").all()).toEqual([{ id: paid.id }]);
    expect(app.db.query("SELECT card_id FROM hybrids").all()).toEqual([{ card_id: paid.id }]);
    expect([...app.objects.keys()].some((key) => key.includes(unpaid.id))).toBe(false);
  });

  test("a card with a Pix still on screen waits for it", async () => {
    const app = setup();
    const { card } = await app.made();
    await drawHybrid(app.env, card.id, origin);
    await app.call(`/api/cards/${card.id}/pix`, { method: "POST", headers: { "x-edit-token": card.editToken } });
    app.db.run("UPDATE hybrids SET created_at = ?", [Date.now() - 8 * 86_400_000]);
    await eraseUnpaidHybrids(app.env, origin);
    expect(app.db.query("SELECT id FROM cards").all()).toEqual([{ id: card.id }]);
    app.db.run("UPDATE orders SET expires_at = ?", [Date.now() - 1]);
    await eraseUnpaidHybrids(app.env, origin);
    expect(app.db.query("SELECT id FROM cards").all()).toEqual([]);
  });

  test("the terms tell the price when it is on", async () => {
    const app = setup();
    expect(await (await app.call("/termos")).text()).toContain("R$\u00a02,99");
    const off = setup({ flag: "off" });
    expect(await (await off.call("/termos")).text()).not.toContain("Cartão com IA");
  });
});
