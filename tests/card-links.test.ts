import { describe, expect, test } from "bun:test";
import { renderCardDocument } from "../src/core/card";
import { proManifest, readCardLinks, readCardLinkUrl } from "../src/core/profissional";
import { CardManifestSchema } from "../src/core/types";
import { createEnv, events, MANIFEST, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");

// biome-ignore lint/suspicious/noExplicitAny: API answers, asserted below.
type Json = any;

const hosted = {
  photoUrl: "https://holocard.test/media/1/photo",
  canonicalUrl: "https://holocard.test/oi-12345678",
  productUrl: "https://holocard.test",
  actions: { createUrl: "https://holocard.test/?de=cartao", reportUrl: "https://holocard.test/denunciar/1" },
};
const azulejo = CardManifestSchema.parse({ ...MANIFEST, template: "azulejo", accent: "natal" });

/** Every <a> of the list under the card. */
const linkTags = (html: string) => html.match(/<a class="pro-link"[^>]*>/g) ?? [];

describe("card links", () => {
  test("only http(s), tel: and mailto: go through, read the way the contacts are", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " javascript:alert(document.cookie)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "ftp://exemplo.com.br",
      "https://user:senha@exemplo.com.br",
      "tel:abc",
      "mailto:ninguem",
      "https://exemplo .com",
      "",
    ]) {
      expect(readCardLinkUrl(bad)).toBeNull();
    }
    expect(readCardLinkUrl("exemplo.com.br/loja?x=1")).toBe("https://exemplo.com.br/loja?x=1");
    expect(readCardLinkUrl("http://exemplo.com.br")).toBe("http://exemplo.com.br/");
    expect(readCardLinkUrl("https://wa.me/5511912345678")).toBe("https://wa.me/5511912345678");
    expect(readCardLinkUrl("tel:(11) 91234-5678")).toBe("tel:+5511912345678");
    expect(readCardLinkUrl("mailto:oi@exemplo.com.br")).toBe("mailto:oi@exemplo.com.br");
    // Reading what was stored changes nothing: the schema compares the two.
    for (const url of ["https://exemplo.com.br/loja?x=1", "tel:+5511912345678", "mailto:oi@exemplo.com.br"]) {
      expect(readCardLinkUrl(url)).toBe(url);
    }
  });

  test("the schema refuses a stored url it would not have written, long labels and too many links", () => {
    const parse = (cardLinks: unknown) => CardManifestSchema.safeParse({ ...MANIFEST, cardLinks }).success;
    expect(parse([{ label: "Loja", icon: "site", url: "https://exemplo.com.br/" }])).toBe(true);
    expect(parse([{ label: "Loja", url: "https://exemplo.com.br/" }])).toBe(true);
    expect(parse([{ label: "Oi", url: "javascript:alert(1)" }])).toBe(false);
    expect(parse([{ label: "Oi", url: "data:text/html,oi" }])).toBe(false);
    expect(parse([{ label: "Oi", url: "exemplo.com.br" }])).toBe(false);
    expect(parse([{ label: "Oi", icon: "tiktok", url: "https://exemplo.com.br/" }])).toBe(false);
    expect(parse([{ label: "x".repeat(41), url: "https://exemplo.com.br/" }])).toBe(false);
    expect(parse([{ label: "a\nb", url: "https://exemplo.com.br/" }])).toBe(false);
    expect(parse(Array.from({ length: 9 }, () => ({ label: "Oi", url: "https://exemplo.com.br/" })))).toBe(false);
    expect(parse(null)).toBe(true);
  });

  test("rows as typed: empty ones left out, the first mistake named", () => {
    expect(readCardLinks([{ label: " Minha  loja ", url: "exemplo.com.br" }, { label: "", url: " " }])).toEqual([
      { label: "Minha loja", icon: "link", url: "https://exemplo.com.br/" },
    ]);
    expect(readCardLinks([{ label: "Oi", url: "javascript:alert(1)" }])).toContain("Confira o endereço do link “Oi”");
    expect(readCardLinks([{ label: "", url: "exemplo.com.br" }])).toContain("nome");
  });

  test("render escaped, sites in a new tab, and count clicks by icon only", () => {
    const html = renderCardDocument(
      {
        ...azulejo,
        cardLinks: [
          { label: '<img src=x onerror=alert(1)> "oi" & tal', icon: "instagram", url: readCardLinkUrl(`exemplo.com.br/o'i?a=1&b="2"`) ?? "" },
          { label: "Ligar", icon: "telefone", url: "tel:+5511912345678" },
          { label: "Escrever", icon: "link", url: "mailto:oi@exemplo.com.br" },
        ],
      },
      hosted,
    );
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt; &quot;oi&quot; &amp; tal");
    expect(html).toContain('href="https://exemplo.com.br/o&#039;i?a=1&amp;b=%222%22"');
    const tags = linkTags(html);
    expect(tags).toHaveLength(3);
    // Sites in a new tab; the phone and the mail app from this one.
    expect(tags[0]).toContain(' target="_blank" rel="noopener noreferrer"');
    for (const tag of tags.slice(1)) expect(tag).not.toContain("target=");
    expect(tags[1]).toContain('href="tel:+5511912345678">');
    expect(tags[2]).toContain('href="mailto:oi@exemplo.com.br">');
    expect(tags.map((tag) => tag.match(/data-kind="(\w+)"/)?.[1])).toEqual(["instagram", "telefone", "link"]);
    // Under the actions, and the page scrolls to them.
    expect(html.indexOf('class="pro-links card-links"')).toBeGreaterThan(html.indexOf('class="card-actions"'));
    expect(html).toContain('name: "link_click"');
    expect(html).not.toMatch(/sendBeacon[^\n]*href/);
  });

  test("on a cartão profissional they join the contacts, also in a new tab", () => {
    const links = [{ kind: "whatsapp" as const, value: "5511912345678" }];
    const cardLinks = [{ label: "Portfólio", icon: "site" as const, url: "https://exemplo.com.br/" }];
    for (const more of [{}, { services: [{ title: "Serviços", items: ["Conserto"] }] }]) {
      const html = renderCardDocument({ ...proManifest({ name: "N", role: "R", about: "A", links, ...more }), cardLinks }, hosted);
      const tags = linkTags(html);
      expect(tags).toHaveLength(2);
      expect(tags[1]).toContain('href="https://exemplo.com.br/" target="_blank" rel="noopener noreferrer"');
      expect(html).not.toContain("card-links");
    }
  });

  test("a card without links renders as it did", () => {
    for (const manifest of [azulejo, CardManifestSchema.parse({ ...MANIFEST, template: "aurora" })]) {
      const before = renderCardDocument(manifest, hosted);
      expect(renderCardDocument({ ...manifest, cardLinks: [] }, hosted)).toBe(before);
      expect(renderCardDocument({ ...manifest, cardLinks: null }, hosted)).toBe(before);
      expect(before).not.toContain("pro-link");
    }
  });
});

describe("card links on the site and over MCP", () => {
  function site(setup = createEnv()) {
    const pending: Array<Promise<unknown>> = [];
    const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
    const request = async (path: string, init?: RequestInit) => {
      const response = await worker.fetch(new Request(`https://holocard.test${path}`, init), setup.env, context as unknown as ExecutionContext);
      await Promise.all(pending);
      return response;
    };
    const json = async (path: string, init?: RequestInit): Promise<Json> => {
      const response = await request(path, init);
      return { status: response.status, ...((await response.json()) as Json) };
    };
    return { ...setup, request, json };
  }

  async function newCard(app: ReturnType<typeof site>) {
    const body = new FormData();
    body.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
    for (const [name, value] of Object.entries({ theme: "natal", message: "Feliz Natal", consent: "yes" })) body.set(name, value);
    return (await app.json("/api/cards", { method: "POST", body })).card;
  }

  test("the creation form saves them, read as typed, and refuses javascript:", async () => {
    const app = site();
    const create = (cardLinks: unknown) => {
      const body = new FormData();
      body.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
      for (const [name, value] of Object.entries({ theme: "natal", message: "Feliz Natal", consent: "yes" })) body.set(name, value);
      body.set("cardLinks", typeof cardLinks === "string" ? cardLinks : JSON.stringify(cardLinks));
      return app.json("/api/cards", { method: "POST", body });
    };
    const made = await create([{ label: " Lista ", icon: "site", url: "exemplo.com.br/lista" }, { label: "", url: "" }]);
    expect(made.status).toBe(201);
    expect(made.card.manifest.cardLinks).toEqual([{ label: "Lista", icon: "site", url: "https://exemplo.com.br/lista" }]);
    expect(app.objects.get(`cards/${made.card.id}/index.html`)).toContain('href="https://exemplo.com.br/lista" target="_blank"');
    for (const bad of [[{ label: "x", url: "javascript:alert(1)" }], [{ label: "x", icon: "tiktok", url: "exemplo.com.br" }], "{nope"]) {
      expect((await create(bad)).status).toBe(400);
    }
    // An agent posting JSON sends the list as it is, read the same way (before the photo is even looked at).
    const json = await app.json("/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ theme: "natal", message: "Feliz Natal", consent: true, cardLinks: [{ label: "Oi", url: "javascript:alert(1)" }] }),
    });
    expect(json.status).toBe(400);
    expect(json.error).toContain("Confira o endereço do link “Oi”");
  });

  test("an edit sets them, keeps them when left out, and null takes them off", async () => {
    const app = site();
    const card = await newCard(app);
    const edit = (manifest: unknown) =>
      app.json(`/api/cards/${card.id}`, { method: "PUT", headers: { "x-edit-token": card.editToken }, body: JSON.stringify({ manifest }) });
    const cardLinks = [{ label: "Loja", icon: "site", url: "https://exemplo.com.br/" }];
    expect((await edit({ ...card.manifest, cardLinks })).card.manifest.cardLinks).toEqual(cardLinks);
    expect(app.objects.get(`cards/${card.id}/index.html`)).toContain('href="https://exemplo.com.br/" target="_blank" rel="noopener noreferrer"');
    expect((await edit({ ...card.manifest, message: "Outra frase" })).card.manifest.cardLinks).toEqual(cardLinks);
    expect((await edit({ ...card.manifest, cardLinks: [{ label: "x", url: "javascript:alert(1)" }] })).status).toBe(400);
    expect((await edit({ ...card.manifest, cardLinks: null })).card.manifest.cardLinks).toBeUndefined();
    expect(app.objects.get(`cards/${card.id}/index.html`)).not.toContain("pro-link");
  });

  test("update_card over MCP reads links as typed and refuses javascript:", async () => {
    const app = site();
    const card = await newCard(app);
    const mcp = async (args: unknown): Promise<Json> =>
      (await app.request("/mcp", {
        method: "POST",
        headers: { authorization: "Bearer test-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "update_card", arguments: args } }),
      })).json();
    const ok = await mcp({ id: card.id, manifest: { ...card.manifest, cardLinks: [{ label: "Zap", icon: "whatsapp", url: "tel:11 91234-5678" }] } });
    expect(ok.result.structuredContent.manifest.cardLinks).toEqual([{ label: "Zap", icon: "whatsapp", url: "tel:+5511912345678" }]);
    const bad = await mcp({ id: card.id, manifest: { ...card.manifest, cardLinks: [{ label: "x", url: "javascript:alert(1)" }] } });
    expect(JSON.stringify(bad)).toContain("Confira o endereço");
  });

  test("a click is counted by its icon; an unknown one is not stored as sent", async () => {
    const app = site();
    for (const kind of ["link", "instagram", "https://exemplo.com.br/?q=segredo"]) {
      const click = { name: "link_click", path: "/oi", from: "cartao", kind };
      expect((await app.request("/e", { method: "POST", body: JSON.stringify(click) })).status).toBe(200);
    }
    expect(events(app.db, "link_click").map(({ dims }) => JSON.parse(dims ?? "{}").kind)).toEqual(["link", "instagram", "unknown"]);
  });
});
