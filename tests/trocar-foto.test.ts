// A published card gets a new photo: same id, slug and URL; what came from the old photo goes.
import { describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");

// biome-ignore lint/suspicious/noExplicitAny: API answers, asserted below.
type Json = any;
const NEW_PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 9, 9, 9, 9]).buffer;

function site(setup = createEnv()) {
  const context = { waitUntil() {}, passThroughOnException() {} };
  const request = (path: string, init?: RequestInit) =>
    worker.fetch(new Request(`https://holocard.test${path}`, init), setup.env, context as unknown as ExecutionContext);
  const json = async (path: string, init?: RequestInit): Promise<Json> => {
    const response = await request(path, init);
    return { status: response.status, ...((await response.json()) as Json) };
  };
  return {
    ...setup,
    request,
    async create(): Promise<Json> {
      const body = new FormData();
      body.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
      for (const [name, value] of Object.entries({ theme: "ano-novo", message: "Feliz ano novo!", consent: "yes" })) {
        body.set(name, value);
      }
      return (await json("/api/cards", { method: "POST", body })).card;
    },
    replace(id: string, token: string | null, photo: ArrayBuffer = NEW_PHOTO) {
      const body = new FormData();
      body.set("photo", new File([photo], "nova.jpg", { type: "image/jpeg" }));
      body.set("consent", "yes");
      return json(`/api/cards/${id}/photo`, { method: "PUT", headers: token ? { "x-edit-token": token } : {}, body });
    },
    mcp: (name: string, args: unknown): Promise<Json> =>
      json("/mcp", {
        method: "POST",
        headers: { authorization: "Bearer test-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
    html: (id: string) => setup.objects.get(`cards/${id}/index.html`) as string,
  };
}

const bytes = (value: unknown) => [...new Uint8Array(value as ArrayBuffer)];

describe("trocar a foto", () => {
  test("keeps id and slug, versions the photo URL, and drops what came from the old photo", async () => {
    const app = site();
    const card = await app.create();
    expect(card.photoUrl).toBe(`https://holocard.test/media/${card.id}/photo`);
    // A WhatsApp preview and layers made for the old photo.
    app.objects.set(`cards/${card.id}/layers/layout.json`, JSON.stringify({ layers: [{ src: "photo", box: [0, 0, 100, 100], depth: 0 }] }));
    app.db.run("UPDATE cards SET social_key = ? WHERE id = ?", [`cards/${card.id}/social.jpg`, card.id]);
    app.objects.set(`cards/${card.id}/social.jpg`, PHOTO);
    const framed = { ...card.manifest, photoHeight: 68, photoPositionX: 10, photoPositionY: 90 };
    expect((await app.request(`/api/cards/${card.id}`, { method: "PUT", headers: { "x-edit-token": card.editToken }, body: JSON.stringify({ manifest: framed }) })).status).toBe(200);

    const { status, card: replaced } = await app.replace(card.id, card.editToken);
    expect(status).toBe(200);
    expect(replaced.id).toBe(card.id);
    expect(replaced.slug).toBe(card.slug);
    expect(replaced.url).toBe(card.url);
    expect(replaced.photoUrl).toMatch(new RegExp(`^https://holocard\\.test/media/${card.id}/photo\\?v=[a-z0-9]+$`));
    expect(replaced.socialKey).toBeNull();
    expect(replaced.socialImageUrl).toBe(replaced.photoUrl); // og falls back to the new photo
    expect([replaced.manifest.photoHeight, replaced.manifest.photoPositionX, replaced.manifest.photoPositionY]).toEqual([56, 50, 50]);
    expect([...app.objects.keys()].filter((key) => key.includes("/layers/") || key.endsWith("social.jpg"))).toEqual([]);
    expect(app.objects.has(`cards/${card.id}/photo.jpg`)).toBe(false);

    const html = app.html(card.id);
    expect(html).toContain(`<meta property="og:image" content="${replaced.photoUrl}"`);
    expect(html).not.toContain(`/media/${card.id}/photo"`);
    expect(bytes(await (await app.request(`/media/${card.id}/photo`)).arrayBuffer())).toEqual(bytes(NEW_PHOTO));
    expect(events(app.db, "photo_replaced").map(({ dims }) => JSON.parse(dims ?? "{}"))).toEqual([{ from: "web" }]);
  });

  test("a custom back stays; the layers cut from the old photo go", async () => {
    const app = site();
    const card = await app.create();
    const dir = `cards/${card.id}/layers/`;
    for (const file of ["mask.png", "front.png", "verso.png"]) app.objects.set(`${dir}${file}`, PHOTO);
    app.objects.set(
      `${dir}layout.json`,
      JSON.stringify({
        v: "abc",
        y: 40,
        layers: [
          { src: "photo", mask: "mask.png", box: [0, 0, 100, 100], depth: 0.5 },
          { src: "front.png", box: [0, 0, 100, 100], depth: 1 },
        ],
        back: "verso.png",
      }),
    );
    expect((await app.replace(card.id, card.editToken)).status).toBe(200);
    expect([...app.objects.keys()].filter((key) => key.startsWith(dir)).sort()).toEqual([`${dir}layout.json`, `${dir}verso.png`]);
    expect(JSON.parse(app.objects.get(`${dir}layout.json`) as string)).toEqual({ v: "abc", y: 40, layers: [], back: "verso.png" });
    const html = app.html(card.id);
    expect(html).toContain(`<img class="azu-back-art" src="https://holocard.test/media/${card.id}/layers/verso.png?v=abc"`);
    expect(html).not.toContain("azu-layer");
    expect(html).not.toContain("holocard ✦");
  });

  test("the brand on the back stays", async () => {
    const app = site();
    const card = await app.create();
    app.db.run("UPDATE cards SET manifest_json = json_set(manifest_json, '$.brand', 'deco') WHERE id = ?", [card.id]);
    const { status, card: replaced } = await app.replace(card.id, card.editToken);
    expect(status).toBe(200);
    expect(replaced.manifest.brand).toBe("deco");
    expect(app.html(card.id)).toContain('class="azu-brand"');
  });

  test("the version changes on every replacement", async () => {
    const app = site();
    const card = await app.create();
    const first = (await app.replace(card.id, card.editToken)).card.photoUrl;
    await Bun.sleep(2);
    const second = (await app.replace(card.id, card.editToken)).card.photoUrl;
    expect(second).not.toBe(first);
    expect(app.html(card.id)).toContain(second);
    expect(app.html(card.id)).not.toContain(first);
  });

  test("a refused photo leaves the old one, the card and its page as they were", async () => {
    let calls = 0;
    const app = site(createEnv({ moderate: () => ({ response: { category: calls++ === 0 ? "none" : "violence" } }) }));
    const card = await app.create();
    const before = app.html(card.id);
    const { status } = await app.replace(card.id, card.editToken);
    expect(status).toBe(422);
    expect(app.html(card.id)).toBe(before);
    expect([...app.objects.keys()].filter((key) => key.includes("/photo"))).toEqual([`cards/${card.id}/photo.jpg`]);
    expect(bytes(await (await app.request(`/media/${card.id}/photo`)).arrayBuffer())).toEqual(bytes(PHOTO));
    expect(events(app.db, "photo_replaced")).toEqual([]);
  });

  test("needs the card's edit token, a JPEG and consent", async () => {
    const app = site();
    const card = await app.create();
    expect((await app.replace(card.id, null)).status).toBe(401);
    expect((await app.replace(card.id, "wrong-token")).status).toBe(401);
    expect((await app.replace(card.id, card.editToken, new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).status).toBe(400);
    const body = new FormData();
    body.set("photo", new File([NEW_PHOTO], "nova.jpg", { type: "image/jpeg" }));
    const noConsent = await app.request(`/api/cards/${card.id}/photo`, { method: "PUT", headers: { "x-edit-token": card.editToken }, body });
    expect(noConsent.status).toBe(400);
    expect(app.objects.has(`cards/${card.id}/photo.jpg`)).toBe(true);
    const mcpWithoutToken = await app.request("/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "set_card_photo", arguments: { id: card.id, imageUrl: "https://holocard.test/exemplos/x.jpg" } } }),
    });
    expect(mcpWithoutToken.status).toBe(401);
  });

  test("over MCP, an image of this site is read from its own files, not fetched", async () => {
    const setup = createEnv();
    const asked: string[] = [];
    (setup.env as unknown as { ASSETS: unknown }).ASSETS = {
      fetch: async (request: Request) => {
        asked.push(new URL(request.url).pathname);
        return new Response(NEW_PHOTO);
      },
    };
    const network = globalThis.fetch;
    globalThis.fetch = (() => Promise.reject(new Error("no network in this test"))) as unknown as typeof fetch;
    try {
      const app = site(setup);
      const card = await app.create();
      const fromAssets = await app.mcp("set_card_photo", { id: card.id, imageUrl: "https://holocard.test/exemplos/gato.jpg" });
      expect(fromAssets.result.isError).toBe(false);
      expect(fromAssets.result.structuredContent.slug).toBe(card.slug);
      expect(asked).toContain("/exemplos/gato.jpg");

      // Another card's photo, by its media URL: read from R2.
      const other = await app.create();
      const fromMedia = await app.mcp("set_card_photo", { id: other.id, imageUrl: fromAssets.result.structuredContent.photoUrl });
      expect(fromMedia.result.isError).toBe(false);
      const key = app.db.query("SELECT photo_key FROM cards WHERE id = ?").get(other.id) as { photo_key: string };
      expect(bytes(app.objects.get(key.photo_key))).toEqual(bytes(NEW_PHOTO));
      expect(events(app.db, "photo_replaced").map(({ dims }) => JSON.parse(dims ?? "{}").from)).toEqual(["mcp", "mcp"]);
    } finally {
      globalThis.fetch = network;
    }
  });
});
