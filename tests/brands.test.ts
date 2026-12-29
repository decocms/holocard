// A brand (deco) goes on the back of a card only for the owner: the MCP token, over the API
// or the admin MCP. Nobody else can pick it, add it with an edit token, or take it off.
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { BRANDS } from "../src/core/brands";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");
const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

function brandEnv() {
  const made = createEnv();
  Object.assign(made.env, { ASSETS: { fetch: async () => new Response(PHOTO) } });
  return made;
}

const call = (env: Env, path: string, method: string, body: unknown, headers: Record<string, string> = {}) =>
  worker.fetch(
    new Request(`https://holocard.test${path}`, {
      method,
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    env,
    context,
  );

const card = { theme: "ano-novo", message: "Feliz 2027, time!", consent: true };
const owner = { authorization: "Bearer test-token" };
// biome-ignore lint/suspicious/noExplicitAny: response shapes are what is checked.
const json = async (response: Response) => (await response.json()) as any;

describe("brand", () => {
  test("without the owner's token the API refuses deco, and records it", async () => {
    const { env, db } = brandEnv();
    for (const headers of [{}, { authorization: "Bearer wrong" }] as Record<string, string>[]) {
      const response = await call(env, "/api/cards", "POST", { ...card, brand: "deco" }, headers);
      expect(response.status).toBe(403);
    }
    expect(db.query("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 0 });
    expect(events(db, "brand_denied")).toHaveLength(2);
  });

  test("the owner gets the deco back, with no holocard mark", async () => {
    const { env, db, objects } = brandEnv();
    const response = await call(env, "/api/cards", "POST", { ...card, brand: "deco" }, owner);
    expect(response.status).toBe(201);
    const { card: made } = await json(response);
    expect(made.manifest.brand).toBe("deco");
    const html = String(objects.get(`cards/${made.id}/index.html`));
    expect(html).toContain('class="azu-brand"');
    expect(html).toContain('aria-label="deco"');
    for (const { src } of BRANDS.deco.relief) {
      expect(html).toContain(src);
      expect(existsSync(`public${src}`)).toBe(true);
    }
    expect(html).toContain('class="azu-brand-foil"');
    expect(html).not.toContain("holocard ✦");
    expect(html).toContain("<title>Feliz ano novo! · deco</title>");
    expect(html).toContain('<meta name="theme-color" content="#07401a" />');
    // The front takes the brand's palette, not the theme's (ano-novo is navy and yellow).
    expect(html).toContain("--hot:#d0ec1a");
    expect(html).toContain("--pale:#eff6cc");
    expect(JSON.parse(events(db, "card_created")[0]?.dims ?? "")).toMatchObject({ brand: "deco" });
  });

  test("an edit token can neither add the brand nor take it off", async () => {
    const { env } = brandEnv();
    const plain = (await json(await call(env, "/api/cards", "POST", card))).card;
    const added = await call(env, `/api/cards/${plain.id}`, "PUT", { manifest: { ...plain.manifest, brand: "deco" } }, { "x-edit-token": plain.editToken });
    expect((await json(added)).card.manifest.brand).toBeUndefined();

    const branded = (await json(await call(env, "/api/cards", "POST", { ...card, brand: "deco" }, owner))).card;
    const { brand: _, ...without } = branded.manifest;
    const removed = await call(env, `/api/cards/${branded.id}`, "PUT", { manifest: without }, { "x-edit-token": branded.editToken });
    expect((await json(removed)).card.manifest.brand).toBe("deco");
  });

  test("the admin MCP creates a deco card from a theme and words", async () => {
    const { env } = brandEnv();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(PHOTO)) as unknown as typeof fetch;
    try {
      const response = await call(env, "/mcp", "POST", {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_card",
          arguments: { imageUrl: "https://example.com/capivara.jpg", theme: "ano-novo", title: "Feliz 2027!", message: "Um ano de muitas vendas.", brand: "deco", password: "senha-forte-1", consent: true },
        },
      }, owner);
      const { result } = await json(response);
      expect(result.structuredContent.manifest).toMatchObject({ template: "azulejo", title: "Feliz 2027!", brand: "deco" });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
