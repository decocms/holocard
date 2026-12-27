import { describe, expect, test } from "bun:test";
import { brCode, brText, crc16, readPixKey } from "../src/core/brcode";
import { CAIXINHA_JOBS, CAIXINHA_PAGE, caixinhaManifest, JOB_MAX } from "../src/core/caixinha";
import { CardManifestSchema, cardManifestJsonSchema } from "../src/core/types";
import { approve, createEnv, events, MANIFEST, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");

// biome-ignore lint/suspicious/noExplicitAny: API answers, asserted below.
type Json = any;
const KEY = "5f0c6a1e-0b1d-4c53-9f6e-000000000001";
const FIELDS = {
  theme: "caixinha",
  name: "Equipe da portaria",
  job: "Portaria",
  message: CAIXINHA_JOBS.portaria.message,
  pixKey: KEY,
  pixName: "José Antônio da Conceição Araújo",
  consent: "yes",
  from: "caixinha",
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
    post: (path: string, token: string, body: unknown = {}) =>
      json(path, { method: "POST", headers: { "x-edit-token": token }, body: JSON.stringify(body) }),
    mcp: (name: string, args: unknown): Promise<Json> =>
      json("/mcp", {
        method: "POST",
        headers: { authorization: "Bearer test-token" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
    html: (id: string) => setup.objects.get(`cards/${id}/index.html`) as string,
  };
}

/** Reads the code the way a bank would, without our encoder. */
function parse(code: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (let at = 0; at < code.length; ) {
    const end = at + 4 + Number(code.slice(at + 2, at + 4));
    fields[code.slice(at, at + 2)] = code.slice(at + 4, end);
    at = end;
  }
  return fields;
}

const codeIn = (html: string) => html.match(/class="pix-code"[^>]*value="([^"]+)"/)?.[1] ?? "";

describe("BR Code", () => {
  test("matches the example in the Central Bank's manual, checksum included", () => {
    const example =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
    expect(brCode({ key: "123e4567-e12b-12d1-a456-426655440000", name: "Fulano de Tal" }, "BRASÍLIA")).toBe(example);
    expect(crc16("123456789")).toBe("29B1");
  });

  test("carries every kind of key, no amount, and nothing about who pays", () => {
    const keys = {
      cpf: "52998224725",
      cnpj: "11222333000181",
      phone: "+5511987654321",
      email: `${"a".repeat(65)}@example.com`,
      random: KEY,
    };
    for (const [kind, key] of Object.entries(keys)) {
      expect(readPixKey(key).map((reading) => reading.kind as string)).toContain(kind);
      const code = brCode({ key, name: "Zé" });
      const { "26": account, "62": extra, "63": sum, ...rest } = parse(code);
      expect(parse(account ?? "")).toEqual({ "00": "br.gov.bcb.pix", "01": key });
      expect(parse(extra ?? "")).toEqual({ "05": "***" });
      expect(rest).toEqual({ "00": "01", "52": "0000", "53": "986", "58": "BR", "59": "Ze", "60": "BRASIL" });
      expect(sum).toBe(crc16(code.slice(0, -4)));
    }
  });

  test("names lose accents and symbols and stop at 25 characters", () => {
    expect(brText("José Antônio da Conceição Araújo", 25)).toBe("Jose Antonio da Conceicao");
    expect(brText("  D. Cida & Cia. ✨ ", 25)).toBe("D Cida Cia");
    expect(brText("Maria das Dores de Souza Lima", 25)).toBe("Maria das Dores de Souza");
  });
});

describe("Pix keys", () => {
  const read = (typed: string) => readPixKey(typed).map(({ kind, key }) => `${kind} ${key}`);

  test("are recognized as people type them", () => {
    expect(read("529.982.247-25")).toEqual(["cpf 52998224725"]);
    expect(read("11.222.333/0001-81")).toEqual(["cnpj 11222333000181"]);
    expect(read("12.abc.345/01de-35")).toEqual(["cnpj 12ABC34501DE35"]); // new CNPJs have letters
    for (const phone of ["(11) 98765-4321", "11 98765 4321", "011987654321", "+55 11 98765-4321", "5511987654321"]) {
      expect(read(phone)).toEqual(["phone +5511987654321"]);
    }
    for (const pasted of ["+55 (011) 98765-4321", "\u202a+55\u00a011\u00a098765\u20114321\u202c", "\u200e(11) 98765\u20134321"]) {
      expect(read(pasted)).toEqual(["phone +5511987654321"]);
    }
    expect(read(`\ufeff${KEY.replaceAll("-", "\u2011")}\u200b`)).toEqual([`random ${KEY}`]);
    expect(read("529.982.247\u201125\u200f")).toEqual(["cpf 52998224725"]);
    expect(read("(55) 98765-4321")).toEqual(["phone +5555987654321"]);
    expect(read(" Cida.Silva@Example.com ")).toEqual(["email cida.silva@example.com"]);
    expect(read(KEY.toUpperCase())).toEqual([`random ${KEY}`]);
  });

  test("are refused when a digit is wrong or the shape is not one", () => {
    const wrong = [
      "", "123", "529.982.247-24", "111.111.111-11", "11.222.333/0001-82", "00000000000000", "(11) 8765-4321",
      "(20) 98765-4321", "cida@", "cida@example", "a b@example.com", `${"a".repeat(66)}@example.com`,
      KEY.slice(0, -1), `${KEY}0`, "https://example.com",
    ];
    for (const typed of wrong) expect(read(typed)).toEqual([]);
  });

  test("11 digits that are a CPF and a phone are the person's call", async () => {
    expect(read("11900000164")).toEqual(["cpf 11900000164", "phone +5511900000164"]);
    expect(read("119.000.001-64")).toEqual(["cpf 11900000164"]);
    expect(read("(11) 90000-0164")).toEqual(["phone +5511900000164"]);
    const app = site();
    const unclear = await app.create({ pixKey: "11900000164" });
    expect(unclear.status).toBe(400);
    expect(unclear.error).toContain("CPF ou Celular");
    expect(app.aiCalls).toHaveLength(0);
    const { card } = await app.create({ pixKey: "11900000164", pixKind: "phone" });
    expect(card.manifest.pix.key).toBe("+5511900000164");
  });
});

describe("making a caixinha", () => {
  test("publishes the words and a Pix that decodes to the key", async () => {
    const app = site();
    const { status, card } = await app.create({ name: "Cida <b>", pixKey: "529.982.247-25" });
    expect(status).toBe(201);
    expect(card.manifest).toMatchObject({
      title: "Cida <b>",
      occasion: "Caixinha · Portaria",
      pix: { key: "52998224725", name: FIELDS.pixName },
    });
    const html = app.html(card.id);
    expect(parse(parse(codeIn(html))["26"] ?? "")["01"]).toBe("52998224725");
    expect(html).toContain("Copiar Pix");
    expect(html).toContain(FIELDS.pixName);
    expect(html).toContain('aria-label="QR code do Pix"');
    expect(html).toContain("/caixinha?de=cartao");
    expect(html).toContain(`/denunciar/${card.id}`);
    expect(html).not.toContain("Cida <b>");
    const page = await app.request(`/${card.slug}`);
    expect(page.headers.get("x-robots-tag")).toBe("noindex");
    expect(page.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  test("pages let the Cloudflare Web Analytics beacon in, and nothing else new", async () => {
    const app = site();
    const { card } = await app.create();
    const directives = (csp: string | null) => Object.fromEntries((csp ?? "").split("; ").map((d) => [d.split(" ")[0], d]));
    const cardCsp = directives((await app.request(`/${card.slug}`)).headers.get("content-security-policy"));
    expect(cardCsp).toEqual({
      "default-src": "default-src 'none'",
      "img-src": "img-src 'self' data:",
      "manifest-src": "manifest-src 'self'",
      "style-src": "style-src 'unsafe-inline'",
      "font-src": "font-src 'self'",
      "script-src": "script-src 'unsafe-inline' https://static.cloudflareinsights.com",
      "connect-src": "connect-src 'self' https://cloudflareinsights.com",
      "base-uri": "base-uri 'none'",
      "form-action": "form-action 'none'",
      "frame-ancestors": "frame-ancestors 'self'",
    });
    const reportCsp = directives((await app.request(`/denunciar/${card.id}`)).headers.get("content-security-policy"));
    expect(reportCsp).toEqual({
      "default-src": "default-src 'none'",
      "style-src": "style-src 'unsafe-inline'",
      "font-src": "font-src 'self'",
      "script-src": "script-src https://static.cloudflareinsights.com",
      "connect-src": "connect-src https://cloudflareinsights.com",
      "form-action": "form-action 'self'",
      "base-uri": "base-uri 'none'",
      "frame-ancestors": "frame-ancestors 'none'",
    });
  });

  test("the key is only in the Pix code: not in tags, links, events, history, AI or MCP", async () => {
    const app = site();
    const { card } = await app.create({ pixKey: "529.982.247-25" });
    await app.post(`/api/cards/${card.id}/revisions`, card.editToken, { prompt: "deixa mais curto" });
    const copied = { name: "pix_copy", path: `/${card.slug}`, from: "cartao", key: "52998224725" };
    expect((await app.request("/e", { method: "POST", body: JSON.stringify(copied) })).status).toBe(200);
    expect(events(app.db, "pix_copy")).toHaveLength(1);
    expect(events(app.db, "card_created").map(({ dims }) => JSON.parse(dims ?? ""))).toEqual([
      { from: "caixinha", theme: "caixinha" },
    ]);
    const answers = [await app.mcp("get_card", { id: card.id }), await app.mcp("list_cards", {})];
    expect(answers[0].result.structuredContent.manifest.pix).toEqual({ name: FIELDS.pixName });

    const html = app.html(card.id);
    expect(html.split("52998224725")).toHaveLength(2);
    expect(html.slice(0, html.indexOf("</head>"))).not.toContain("52998224725");
    const elsewhere = [
      card.slug,
      JSON.stringify(app.aiCalls),
      JSON.stringify(answers),
      JSON.stringify(app.db.query("SELECT * FROM events").all()),
      JSON.stringify(app.db.query("SELECT * FROM card_revisions").all()),
    ];
    for (const text of elsewhere) expect(text).not.toContain("52998224725");
  });

  test("the funnel tells the animal from an own photo, and nothing else gets in", async () => {
    const app = site();
    for (const picture of ["animal", "own", "outra coisa"]) expect((await app.create({ picture })).status).toBe(201);
    expect((await app.create({ theme: "natal", message: "Feliz Natal", picture: "animal" })).status).toBe(201);
    expect(events(app.db, "card_created").map(({ dims }) => JSON.parse(dims ?? "").picture)).toEqual([
      "animal",
      "own",
      undefined,
      "animal",
    ]);
  });

  test("says what is wrong, before any paid check", async () => {
    const app = site();
    const refused: Array<[Record<string, string>, string]> = [
      [{ pixKey: "529.982.247-24" }, "chave Pix não é válida"],
      [{ pixKey: "" }, "chave Pix não é válida"],
      [{ pixKey: KEY, pixKind: "cpf" }, "tipo da sua chave"],
      [{ pixName: "" }, "nome de quem recebe"],
      [{ pixName: "✨" }, "nome de quem recebe"],
      [{ name: " " }, "nome da pessoa ou da equipe"],
      [{ job: "a".repeat(JOB_MAX + 1) }, "trabalho"],
      [{ message: "a".repeat(321) }, "recado"],
      [{ consent: "" }, "maior de 18"],
    ];
    for (const [fields, message] of refused) {
      const answer = await app.create(fields);
      expect(answer.status).toBe(400);
      expect(answer.error).toContain(message);
    }
    expect(app.aiCalls).toHaveLength(0);
    expect(app.objects.size).toBe(0);
  });

  test("every ready message fits the card, and the page has its color from the first paint", async () => {
    for (const [job, { label, message }] of Object.entries(CAIXINHA_JOBS)) {
      expect(await Bun.file(new URL(`../public/exemplos/caixinha-${job}.webp`, import.meta.url)).exists()).toBe(true);
      const manifest = caixinhaManifest({ name: "Cida", job: label, message, pix: { key: KEY, name: "Cida" } });
      expect(CardManifestSchema.parse(manifest)).toEqual(manifest);
    }
    expect(caixinhaManifest({ name: "x", job: "a".repeat(JOB_MAX), message: "x" }).occasion.length).toBeLessThanOrEqual(40);
    const page = await Bun.file(new URL("../caixinha.html", import.meta.url)).text();
    expect(page).toContain(`style="--page: ${CAIXINHA_PAGE}"`);
    expect(page).toContain(`name="theme-color" content="${CAIXINHA_PAGE}"`);
    const config = await Bun.file(new URL("../wrangler.jsonc", import.meta.url)).text();
    expect(config.match(/"run_worker_first": \[.*\]/)?.[0]).toContain('"/caixinha"');
    const app = site();
    expect(await (await app.request("/caixinha")).text()).toBe("asset /caixinha");
    expect(events(app.db, "pageview").map(({ path }) => path)).toEqual(["/caixinha"]);
  });
});

describe("the key belongs to who has the card", () => {
  test("changes only with the edit token, and the old one is gone", async () => {
    const app = site();
    const { card } = await app.create({ pixKey: "529.982.247-25" });
    const next = { ...card.manifest, pix: { key: KEY, name: "Cida Souza" } };
    expect((await app.edit(card.id, "outra-chave", next)).status).toBe(401);
    expect((await app.edit(card.id, card.editToken, { ...next, pix: { key: "529.982.247-25", name: "x" } })).status).toBe(400);
    expect(app.html(card.id)).toContain("52998224725");
    expect((await app.edit(card.id, card.editToken, next)).card.manifest.pix).toEqual(next.pix);
    expect(parse(parse(codeIn(app.html(card.id)))["26"] ?? "")["01"]).toBe(KEY);
    expect(JSON.stringify(app.db.query("SELECT * FROM cards, card_revisions").all())).not.toContain("52998224725");
    expect([...app.objects.values()].join()).not.toContain("52998224725");
  });

  test("an editor that leaves it out, the AI and the MCP owner keep it as it is", async () => {
    const app = site();
    const { card } = await app.create();
    const { pix, ...rest } = card.manifest;
    const pixOf = () => JSON.parse((app.db.query("SELECT manifest_json AS m FROM cards").get() as { m: string }).m).pix;

    expect((await app.edit(card.id, card.editToken, { ...rest, message: "Boas festas!" })).status).toBe(200);
    expect(pixOf()).toEqual(pix);

    const revised = await app.post(`/api/cards/${card.id}/revisions`, card.editToken, { prompt: "deixa mais curto" });
    expect(revised.card.manifest).toMatchObject({ title: FIELDS.name, occasion: "Caixinha · Portaria", pix });
    expect(revised.card.manifest.message).toBe(MANIFEST.message);

    const swap = { ...rest, title: "Outro nome", pix: { key: "52998224725", name: "Outra pessoa" } };
    expect((await app.mcp("update_card", { id: card.id, manifest: swap })).result.isError).toBe(false);
    expect(pixOf()).toEqual(pix);
    expect(app.html(card.id)).toContain("Outro nome");
    expect(Object.keys(cardManifestJsonSchema.properties)).not.toContain("pix");
  });

  test("a slow edit never puts back the key it started from", async () => {
    let slow = false;
    let entered = () => {};
    let release = () => {};
    const setup = createEnv({
      moderate: async () => {
        if (slow) {
          slow = false;
          await new Promise<void>((done) => {
            release = done;
            entered();
          });
        }
        return approve();
      },
    });
    const app = site(setup);
    const { card } = await app.create({ pixKey: "529.982.247-25" });
    const { pix: _, ...rest } = card.manifest;
    const slowly = async (start: () => Promise<Json>, key: string) => {
      const waiting = new Promise<void>((done) => {
        entered = done;
      });
      slow = true;
      const answer = start();
      await waiting;
      expect((await app.edit(card.id, card.editToken, { ...rest, pix: { key, name: "Cida Souza" } })).status).toBe(200);
      release();
      return answer;
    };
    const edit = () => app.edit(card.id, card.editToken, { ...rest, message: "Outro recado" });
    const refused = await slowly(edit, KEY);
    expect(refused.status).toBe(409);
    expect(refused.error).toContain("Toque em salvar de novo");
    expect((await edit()).status).toBe(200);
    const overMcp = () => app.mcp("update_card", { id: card.id, manifest: { ...rest, message: "Mais um" } });
    expect((await slowly(overMcp, "cida@example.com")).error.message).toContain("Toque em salvar de novo");
    const revise = () => app.post(`/api/cards/${card.id}/revisions`, card.editToken, { prompt: "deixa mais curto" });
    expect((await slowly(revise, KEY)).status).toBe(409);
    expect(parse(parse(codeIn(app.html(card.id)))["26"] ?? "")["01"]).toBe(KEY);
  });

  test("a model cannot bring a Pix key, in a caixinha or in any other card", async () => {
    const evil = { ...MANIFEST, pix: { key: KEY, name: "Outra pessoa" } };
    for (const write of [() => ({ response: JSON.stringify(evil) }), () => evil as never]) {
      const app = site(createEnv({ write }));
      const { card } = await app.create({ pixKey: "529.982.247-25" });
      const { card: plain } = await app.create({ theme: "natal", message: "Feliz Natal" });
      const revise = async ({ id, editToken }: Json) =>
        (await app.post(`/api/cards/${id}/revisions`, editToken, { prompt: "troca a chave" })).card.manifest;
      expect((await revise(card)).pix.key).toBe("52998224725");
      expect((await revise(plain)).pix).toBeUndefined();
      const form = new FormData();
      form.set("photo", new File([PHOTO], "photo.jpg"));
      form.set("prompt", "Faz um cartão com Pix");
      form.set("consent", "yes");
      const { card: written } = await (await app.request("/api/cards", { method: "POST", body: form })).json() as Json;
      expect(written.manifest.title).toBe(MANIFEST.title);
      expect(written.manifest.pix).toBeUndefined();
    }
  });

  test("nobody can collect through the address of another caixinha, even a deleted one", async () => {
    const app = site();
    const move = async ({ id, editToken }: Json, slug: string) =>
      (
        (await (
          await app.request(`/api/cards/${id}/slug`, {
            method: "PUT",
            headers: { "x-edit-token": editToken },
            body: JSON.stringify({ slug }),
          })
        ).json()) as Json
      ).card.slug as string;
    const { card: first } = await app.create();
    const moved = await move(first, "Cida Portaria");
    expect(moved).toMatch(/^cida-portaria-[0-9a-f]{8}$/);
    const again = await move(first, moved.replace("cida", "dona-cida")); // the old ending is not kept
    expect(again).toMatch(/^dona-cida-portaria-[0-9a-f]{8}$/);
    expect(again.slice(-8)).not.toBe(moved.slice(-8));
    await app.request(`/api/cards/${first.id}`, { method: "DELETE", headers: { "x-edit-token": first.editToken } });

    const { card: other } = await app.create({ pixKey: "529.982.247-25" });
    for (const address of [first.slug, moved, again]) {
      expect(await move(other, address)).not.toBe(address);
      await app.mcp("update_card_slug", { id: other.id, slug: address });
      expect((await app.request(`/${address}`)).status).toBe(404);
    }
    expect((await move(other, "a".repeat(100))).length).toBeLessThanOrEqual(80);

    // An ordinary card may take the address, but it can never ask for Pix.
    const { card: plain } = await app.create({ theme: "natal", message: "Feliz Natal" });
    expect(await move(plain, "feliz-natal")).toBe("feliz-natal");
    const withPix = { ...plain.manifest, pix: { key: KEY, name: "x" } };
    expect((await app.edit(plain.id, plain.editToken, withPix)).status).toBe(400);
    await app.mcp("update_card", { id: plain.id, manifest: withPix });
    expect(app.html(plain.id)).not.toContain("pix-code");
  });

  test("goes away with the card", async () => {
    const app = site();
    const { card } = await app.create({ pixKey: "529.982.247-25" });
    await app.request(`/api/cards/${card.id}`, { method: "DELETE", headers: { "x-edit-token": card.editToken } });
    expect(app.objects.size).toBe(0);
    expect(app.db.query("SELECT COUNT(*) AS n FROM cards").get()).toEqual({ n: 0 });
    expect(app.db.query("SELECT COUNT(*) AS n FROM card_revisions").get()).toEqual({ n: 0 });
  });
});

describe("free, and honest about what it is", () => {
  test("cannot be charged", async () => {
    const app = site();
    Object.assign(app.env, {
      ABACATEPAY_API_KEY: "k",
      ABACATEPAY_WEBHOOK_SECRET: "s",
      SELLER_NAME: "Loja",
      SELLER_CNPJ: "cnpj",
      SELLER_CONTACT: "contato",
    });
    const { card } = await app.create();
    const answer = await app.post(`/api/cards/${card.id}/pix`, card.editToken);
    expect(answer.status).toBe(409);
    expect(answer.error).toContain("grátis");
    expect(app.db.query("SELECT COUNT(*) AS n FROM orders").get()).toEqual({ n: 0 });
    expect(app.html(card.id)).not.toContain("9,90");
  });

  test("only a caixinha gets the softer rule about asking for money, at every check", async () => {
    const app = site();
    const { card } = await app.create();
    await app.edit(card.id, card.editToken, { ...card.manifest, message: "Boas festas!" });
    const rules = () => app.aiCalls.map(({ input }) => String(input.messages[0]?.content));
    expect(rules()).toHaveLength(2);
    for (const rule of rules()) expect(rule).toContain("voluntary tip");
    expect(JSON.stringify(app.aiCalls)).toContain(FIELDS.pixName); // it is public, so it is checked

    const other = site();
    const body = { theme: "natal", message: "Feliz Natal" };
    const { card: plain } = await other.create(body);
    expect(String(other.aiCalls[0]?.input.messages[0]?.content)).not.toContain("voluntary tip");
    expect(String(other.aiCalls[0]?.input.messages[0]?.content)).toContain("requests for money");
    const sneaked = await other.edit(plain.id, plain.editToken, { ...plain.manifest, pix: card.manifest.pix });
    expect(sneaked.status).toBe(400);
  });

  test("a report can say the person is not who they claim", async () => {
    const app = site();
    const { card } = await app.create();
    const { card: plain } = await app.create({ theme: "natal", message: "Feliz Natal" });
    const report = { method: "POST", body: new URLSearchParams({ reason: "falso" }) };
    expect(await (await app.request(`/denunciar/${card.id}`)).text()).toContain("o Pix é de outra pessoa");
    expect(await (await app.request(`/denunciar/${card.id}`, report)).text()).toContain("Fale com o seu banco");
    expect((await app.request(`/denunciar/${plain.id}`, report)).status).toBe(400);
  });
});

describe("every other card", () => {
  test("keeps its page without any Pix, and manifests stored before still parse", async () => {
    expect(CardManifestSchema.parse(MANIFEST)).toEqual(MANIFEST as Json);
    const app = site();
    const { card } = await app.create({ theme: "natal", message: "Feliz Natal" });
    expect(card.manifest.pix).toBeUndefined(); // the Pix fields of the form are ignored
    expect(app.html(card.id)).not.toContain("pix");
    expect(app.html(card.id)).toContain("Fazer um para a minha família");
  });

  test("cannot take the address of the page", async () => {
    const app = site();
    const { card } = await app.create({ theme: "natal", message: "Feliz Natal" });
    const answer = await app.request(`/api/cards/${card.id}/slug`, {
      method: "PUT",
      headers: { "x-edit-token": card.editToken },
      body: JSON.stringify({ slug: "Caixinha" }),
    });
    expect(answer.status).toBe(409);
  });
});
