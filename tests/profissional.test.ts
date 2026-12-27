import { describe, expect, test } from "bun:test";
import { renderCardDocument } from "../src/core/card";
import { LINK_KINDS, PRO_PAGE, proManifest, readLink } from "../src/core/profissional";
import { CardManifestSchema } from "../src/core/types";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");

// biome-ignore lint/suspicious/noExplicitAny: API answers, asserted below.
type Json = any;
const FIELDS = {
  theme: "profissional",
  name: "Jorge Eletricista",
  role: "Instalações elétricas",
  about: "Instalação e conserto. Atendo com hora marcada.",
  whatsapp: "(11) 91234-5678",
  instagram: "@jorge.eletrica",
  consent: "yes",
  from: "profissional",
};

function site(setup = createEnv()) {
  const pending: Array<Promise<unknown>> = [];
  const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
  const request = async (path: string, init?: RequestInit) => {
    const response = await worker.fetch(
      new Request(`https://holocard.test${path}`, init),
      setup.env,
      context as unknown as ExecutionContext,
    );
    await Promise.all(pending);
    return response;
  };
  const json = async (path: string, init?: RequestInit): Promise<Json> => {
    const response = await request(path, init);
    return { status: response.status, ...((await response.json()) as Json) };
  };
  return {
    ...setup,
    request,
    create(fields: Record<string, string> = {}) {
      const body = new FormData();
      body.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
      for (const [name, value] of Object.entries({ ...FIELDS, ...fields })) body.set(name, value);
      return json("/api/cards", { method: "POST", body });
    },
    edit: (id: string, token: string, manifest: unknown) =>
      json(`/api/cards/${id}`, {
        method: "PUT",
        headers: { "x-edit-token": token },
        body: JSON.stringify({ manifest }),
      }),
    html: (id: string) => setup.objects.get(`cards/${id}/index.html`) as string,
  };
}

describe("links", () => {
  test("are read as people type them, and reading again changes nothing", () => {
    expect(readLink("whatsapp", "(11) 91234-5678")).toBe("5511912345678");
    expect(readLink("telefone", "+55 11 3333-4444")).toBe("551133334444");
    expect(readLink("whatsapp", "(011) 91234-5678")).toBe("5511912345678");
    // The link the Instagram app shares for a profile.
    expect(readLink("instagram", "https://www.instagram.com/jorge.eletrica?igsh=MWx6bTZ0")).toBe("jorge.eletrica");
    expect(readLink("instagram", "https://www.instagram.com/Jorge.Eletrica/?hl=pt")).toBe("jorge.eletrica");
    expect(readLink("site", "jorge.com.br/contato")).toBe("https://jorge.com.br/contato");
    expect(readLink("email", " jorge@example.com ")).toBe("jorge@example.com");
    expect(readLink("endereco", "Rua  A, 10 -  Centro")).toBe("Rua A, 10 - Centro");
    for (const [kind, typed] of [
      ["whatsapp", "11912345678"],
      ["site", "http://example.com"],
      ["instagram", "jorge"],
    ] as const) {
      const value = readLink(kind, typed) ?? "";
      expect(readLink(kind, value)).toBe(value);
    }
  });

  test("refuse other schemes and anything that is not the field", () => {
    const wrong = [
      ["site", "javascript:alert(1)"],
      ["site", "data:text/html,<b>"],
      ["site", "https://user:pass@example.com"],
      ["site", "ftp://example.com"],
      ["site", "localhost"],
      ["whatsapp", "123"],
      ["whatsapp", "javascript:1"],
      ["instagram", "a b"],
      ["email", "x@y"],
      ["email", "a@b.com?bcc=c@d.com"],
      ["endereco", "<script>"],
    ] as const;
    for (const [kind, typed] of wrong) expect(readLink(kind, typed)).toBeNull();
  });

  test("the schema only takes links as readLink stores them, one of each", () => {
    const base = proManifest({ name: "x", role: "y", about: "z" });
    const parse = (links: unknown) => CardManifestSchema.safeParse({ ...base, links }).success;
    expect(parse([{ kind: "whatsapp", value: "5511912345678" }])).toBe(true);
    expect(parse([{ kind: "site", value: "javascript:alert(1)" }])).toBe(false);
    expect(parse([{ kind: "whatsapp", value: "(11) 91234-5678" }])).toBe(false);
    expect(parse([{ kind: "whatsapp", value: "5511912345678" }, { kind: "whatsapp", value: "5511912345679" }])).toBe(false);
  });
});

describe("making a cartão profissional", () => {
  test("publishes a page that opens straight to the card and its buttons", async () => {
    const app = site();
    const { status, card } = await app.create({ name: "Jorge <b>", endereco: "Rua A, 10" });
    expect(status).toBe(201);
    expect(card.manifest).toMatchObject({
      title: "Jorge <b>",
      occasion: FIELDS.role,
      links: [
        { kind: "whatsapp", value: "5511912345678" },
        { kind: "instagram", value: "jorge.eletrica" },
        { kind: "endereco", value: "Rua A, 10" },
      ],
    });
    const html = app.html(card.id);
    expect(html).toContain('href="https://wa.me/5511912345678"');
    expect(html).toContain('href="https://www.instagram.com/jorge.eletrica/"');
    expect(html).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=Rua%20A%2C%2010"');
    expect(html).toContain("(11) 91234-5678");
    expect(html).toContain("/profissional?de=cartao");
    expect(html).toContain(`/denunciar/${card.id}`);
    expect(html).not.toContain("Jorge <b>");
    // No opening and nothing that asks for the motion sensors.
    expect(html).not.toContain('class="holo-reveal"');
    expect(html).not.toContain("requestPermission");
    expect(html).not.toContain("deviceorientation");
    expect(html).toContain("pointermove");
    expect(events(app.db, "card_created").map(({ dims }) => JSON.parse(dims ?? ""))).toEqual([
      { from: "profissional", theme: "profissional" },
    ]);
    // The check knows the contacts are the owner's own, and still sees them.
    const [check] = app.aiCalls.filter(({ model }) => model === "moderation-model");
    expect(JSON.stringify(check?.input.messages)).toContain("business card");
    expect(JSON.stringify(check?.input.messages)).toContain("5511912345678");
  });

  test("a wrong field gets its own answer, and some contact is needed", async () => {
    const app = site();
    expect((await app.create({ site: "javascript:alert(1)" })).error).toBe("Confira o campo Site.");
    expect((await app.create({ whatsapp: "", instagram: "" })).error).toContain("pelo menos um contato");
    expect((await app.create({ role: "" })).error).toContain("o que você faz");
    expect(app.objects.size).toBe(0);
  });

  test("an edit keeps the links, and no other card can gain them", async () => {
    const app = site();
    const { card } = await app.create();
    const { links: _, ...withoutLinks } = card.manifest;
    const kept = await app.edit(card.id, card.editToken, { ...withoutLinks, message: "Agora também à noite." });
    expect(kept.card.manifest.links).toEqual(card.manifest.links);
    const changed = await app.edit(card.id, card.editToken, {
      ...card.manifest,
      links: [{ kind: "telefone", value: "551133334444" }],
    });
    expect(changed.card.manifest.links).toEqual([{ kind: "telefone", value: "551133334444" }]);

    const other = await app.create({ theme: "natal", message: "Feliz Natal" });
    const refused = await app.edit(other.card.id, other.card.editToken, {
      ...other.card.manifest,
      links: [{ kind: "whatsapp", value: "5511912345678" }],
    });
    expect(refused.status).toBe(400);
    const checks = app.aiCalls.filter(({ model }) => model === "moderation-model");
    expect(JSON.stringify(checks.at(-1)?.input.messages)).not.toContain("business card");
  });

  test("link clicks are counted by kind, and the page has its route and color", async () => {
    const app = site();
    const click = { name: "link_click", path: "/jorge", from: "cartao", kind: "whatsapp" };
    expect((await app.request("/e", { method: "POST", body: JSON.stringify(click) })).status).toBe(200);
    expect(JSON.parse(events(app.db, "link_click")[0]?.dims ?? "{}")).toMatchObject({ from: "cartao", kind: "whatsapp" });
    expect(await (await app.request("/profissional")).text()).toBe("asset /profissional");
    expect(events(app.db, "pageview").map(({ path }) => path)).toEqual(["/profissional"]);
    const config = await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text();
    expect(config.match(/"run_worker_first": \[.*\]/)?.[0]).toContain('"/profissional"');
    const page = await Bun.file(new URL("../profissional.html", import.meta.url)).text();
    expect(page).toContain(`style="--page: ${PRO_PAGE}"`);
    expect(page).toContain(`name="theme-color" content="${PRO_PAGE}"`);
  });

  test("every kind renders, escaped, without the opening of the other cards", () => {
    const links = LINK_KINDS.map((kind) => ({
      kind,
      value: readLink(kind, { whatsapp: "11912345678", telefone: "1133334444", instagram: "x", site: "x.com/?a=1&b=\"2\"", email: "a@b.com", endereco: "Rua \"B\" & C" }[kind]) ?? "",
    }));
    const html = renderCardDocument(proManifest({ name: "N", role: "R", about: "A", links }), {
      photoUrl: "/p.jpg",
      actions: { createUrl: "/profissional", reportUrl: "/denunciar/1" },
    });
    expect(html.match(/class="pro-link"/g)).toHaveLength(LINK_KINDS.length);
    expect(html).toContain('href="tel:+551133334444"');
    expect(html).toContain('href="mailto:a@b.com"');
    expect(html).toContain('href="https://x.com/?a=1&amp;b=%222%22"');
    expect(html).toContain("Rua &quot;B&quot; &amp; C");
    expect(html).not.toContain("Deslize para abrir");
  });
});
