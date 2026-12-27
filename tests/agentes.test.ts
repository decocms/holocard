// Agents make a card in one JSON call, with an animal from the gallery: the same
// path as the site (limits, moderation, funnel), only without an upload.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { agentPrompt } from "../src/core/agent-prompt";
import { ANIMAIS } from "../src/core/animais";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

/** The harness ASSETS answers text; here the animal JPEGs answer as JPEGs. */
function agentEnv() {
  const made = createEnv();
  const assets: string[] = [];
  Object.assign(made.env, {
    ASSETS: {
      fetch: async (request: Request) => {
        const path = new URL(request.url).pathname;
        assets.push(path);
        return path.endsWith(".jpg") ? new Response(PHOTO) : new Response("not found", { status: 404 });
      },
    },
  });
  return { ...made, assets };
}

const postJson = (env: Env, body: unknown) =>
  worker.fetch(
    new Request("https://holocard.test/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    env,
    context,
  );

// biome-ignore lint/suspicious/noExplicitAny: response shapes are what is checked.
const json = async (response: Response) => (await response.json()) as any;

describe("gallery", () => {
  test("every animal has its picture, thumb and JPEG in public/exemplos", () => {
    for (const { file: name } of ANIMAIS) {
      for (const ending of [".webp", "-160.webp", ".jpg"]) expect(existsSync(`public/exemplos/${name}${ending}`)).toBe(true);
      const jpeg = readFileSync(`public/exemplos/${name}.jpg`);
      expect([...jpeg.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
    }
    expect(new Set(ANIMAIS.map(({ id }) => id)).size).toBe(ANIMAIS.length);
  });

  test("GET /api/animais lists them with absolute URLs, and /animais shows them", async () => {
    const { env } = agentEnv();
    const response = await worker.fetch(new Request("https://holocard.test/api/animais"), env, context);
    const { animais, themes } = await json(response);
    expect(animais.map(({ id }: { id: string }) => id)).toEqual(ANIMAIS.map(({ id }) => id));
    expect(animais[5]).toEqual({
      id: "coelho-obrigado",
      name: "Coelho com buquê de flores",
      theme: "obrigado",
      image: "https://holocard.test/exemplos/obrigado.webp",
      thumb: "https://holocard.test/exemplos/obrigado-160.webp",
    });
    expect(themes).toContain("aniversario");
    const page = await worker.fetch(new Request("https://holocard.test/animais"), env, context);
    const html = await page.text();
    for (const { id } of ANIMAIS) expect(html).toContain(`<code>${id}</code>`);
  });

  test("llms.txt and the skill name only animals that exist", () => {
    const ids = new Set<string>(ANIMAIS.map(({ id }) => id));
    const animal = /`((?:gato|araras|tucano|capivara|caramelo|coelho|tatu|onca|cachorro|coruja)-[a-z-]+)`|"animal": "([^"]+)"/g;
    for (const doc of [file("public/llms.txt"), file("public/skill.md")]) {
      const named = [...doc.matchAll(animal)].map(([, quoted, field]) => quoted ?? field ?? "");
      expect(named.length).toBeGreaterThan(5);
      for (const id of named) expect([id, ids.has(id)]).toEqual([id, true]);
    }
  });
});

describe("POST /api/cards as JSON", () => {
  test("an animal id publishes its JPEG, moderated, counted as api", async () => {
    const { env, db, objects, aiCalls, assets } = agentEnv();
    const response = await postJson(env, {
      theme: "obrigado",
      animal: "onca-coleta",
      title: "Valeu, pessoal da coleta!",
      message: "Obrigado pelo ano todo.",
      signature: "Rua 3",
      consent: true,
    });
    expect(response.status).toBe(201);
    const { card } = await json(response);
    expect(card.manifest).toMatchObject({ title: "Valeu, pessoal da coleta!", message: "Obrigado pelo ano todo.", signature: "Rua 3" });
    expect(card.editToken).toBeString();
    expect(assets).toEqual(["/exemplos/caixinha-coleta.jpg"]);
    expect(objects.get(`cards/${card.id}/photo.jpg`)).toBeDefined();
    expect(aiCalls.filter(({ model }) => model === "moderation-model")).toHaveLength(1);
    expect(JSON.parse(events(db, "card_created")[0]?.dims ?? "")).toEqual({ from: "api", theme: "obrigado", picture: "animal" });
  });

  test("without photo or animal, the card gets the animal of its theme", async () => {
    const { env, assets } = agentEnv();
    const response = await postJson(env, { theme: "natal", message: "Feliz Natal, vó!", consent: true });
    expect(response.status).toBe(201);
    expect(assets).toEqual(["/exemplos/natal.jpg"]);
  });

  test("the examples in llms.txt and the skill publish as written", async () => {
    for (const doc of [file("public/llms.txt"), file("public/skill.md")]) {
      for (const [, body = ""] of doc.matchAll(/^curl https:\/\/holocard\.page\/api\/cards -H 'content-type: application\/json' -d '([\s\S]*?)'\n/gm)) {
        const { env } = agentEnv();
        const response = await postJson(env, JSON.parse(body));
        expect(response.status).toBe(201);
      }
    }
    expect(file("public/skill.md")).toStartWith("---\nname: holocard\ndescription: ");
  });

  test("mistakes are clear 400s, in pt-BR and English, and nothing is published", async () => {
    const { env, aiCalls } = agentEnv();
    const cases: Array<[unknown, string]> = [
      [{ theme: "amor", animal: "dragao", message: "Oi, amor", consent: true }, "/api/animais"],
      [{ theme: "amor", message: "Oi, amor" }, "maior de 18 e pode publicar este cartão"],
      [{ theme: "halloween", message: "Oi", consent: true }, "tema"],
      [{ theme: "caixinha", name: "Seu Zé", consent: true }, "foto"],
      [["não é um objeto"], "objeto JSON"],
    ];
    for (const [body, words] of cases) {
      const response = await postJson(env, body);
      const payload = await json(response);
      expect([response.status, payload.error]).toEqual([400, expect.stringContaining(words)]);
      expect(payload.error_en).toContain("Fix it");
    }
    expect(aiCalls).toHaveLength(0);
  });

  test("a refused animal card is a 422: moderation is never skipped", async () => {
    const { env, objects } = createEnv({ moderate: () => ({ response: { category: "violence" } }) });
    Object.assign(env, { ASSETS: { fetch: async () => new Response(PHOTO) } });
    const response = await postJson(env, { theme: "amor", animal: "araras-amor", message: "Texto ruim", consent: true });
    expect(response.status).toBe(422);
    expect((await json(response)).error_en).toContain("safety check");
    expect(objects.size).toBe(0);
  });

  test("the daily limit per address counts agent cards too", async () => {
    const { env } = agentEnv();
    Object.assign(env, { DAILY_CREATE_LIMIT: "1" });
    const body = { theme: "amor", message: "Oi, amor", consent: true };
    expect((await postJson(env, body)).status).toBe(201);
    expect((await postJson(env, body)).status).toBe(429);
  });
});

describe("the prompt the site copies for an agent", () => {
  test("every kind points to llms.txt and the gallery, and waits for a yes", () => {
    for (const kind of ["normal", "natal", "caixinha", "profissional"] as const) {
      const prompt = agentPrompt(kind, "https://holocard.test");
      expect(prompt).toStartWith("Leia https://holocard.test/llms.txt ");
      expect(prompt).toContain("https://holocard.test/animais");
      expect(prompt).toContain("só publique se eu disser sim");
      expect(prompt).toContain("pronto para eu mandar no WhatsApp");
      expect(prompt.length).toBeLessThan(700);
    }
    expect(agentPrompt("caixinha", "")).toContain("Use só a chave que eu te passar, nunca invente uma.");
    expect(agentPrompt("profissional", "")).toContain("nunca invente");
  });

  test("the caixinha in llms.txt publishes once the human gives their own key", async () => {
    const example = file("public/llms.txt").match(/^\{"theme": "caixinha".*\}$/m)?.[0] ?? "";
    expect(example).toContain("YOUR_HUMANS_OWN_PIX_KEY");
    const { env } = agentEnv();
    const response = await postJson(env, JSON.parse(example.replace("YOUR_HUMANS_OWN_PIX_KEY", "ze.portaria@gmail.com")));
    expect(response.status).toBe(201);
    const { card } = await json(response);
    expect(card.manifest).toMatchObject({ title: "Seu Zé", occasion: "Caixinha · Portaria", pix: { key: "ze.portaria@gmail.com" } });
    // Left as written, the placeholder is refused: an agent that copies it publishes nothing.
    expect((await postJson(env, JSON.parse(example))).status).toBe(400);
    // So is an example key an agent made up to fill the blank.
    for (const key of ["ze@example.com", "pix@exemplo.example", "a@b.test", "00000000-0000-0000-0000-000000000000"]) {
      const refused = await postJson(env, JSON.parse(example.replace("YOUR_HUMANS_OWN_PIX_KEY", key)));
      expect([refused.status, (await json(refused)).error]).toEqual([400, "Essa chave Pix é um exemplo. Use a sua chave de verdade."]);
    }
  });
});
