import { describe, expect, test } from "bun:test";
import { passwordMatches } from "../src/worker/auth";
import { CARD_THEMES, type CardTheme, phraseOf, themedManifest } from "../src/core/themes";
import { CardManifestSchema } from "../src/core/types";
import { themeOrder } from "../src/core/datas";
import { themeAnimal } from "../src/core/animais";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");
const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

async function post(setup: ReturnType<typeof createEnv>, fields: Record<string, string>) {
  const body = new FormData();
  body.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
  for (const [name, value] of Object.entries({ consent: "yes", ...fields })) body.set(name, value);
  const response = await worker.fetch(
    new Request("https://holocard.test/api/cards", { method: "POST", body }),
    setup.env,
    context,
  );
  // biome-ignore lint/suspicious/noExplicitAny: a card or an error, asserted below.
  return { status: response.status, ...((await response.json()) as any) };
}

const models = (setup: ReturnType<typeof createEnv>) => setup.aiCalls.map(({ model }) => model);

test("each theme is a valid card with its own color, readable on the page", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const themes = Object.entries(CARD_THEMES);
  for (const [id, { example, page }] of themes) {
    const manifest = themedManifest(id as CardTheme, { message: example });
    expect(CardManifestSchema.parse(manifest)).toEqual(manifest);
    expect(1.05 / (luminance(page) + 0.05)).toBeGreaterThan(7); // white text
  }
  expect(new Set(themes.map(([, { accent }]) => accent)).size).toBe(themes.length);
});

test("the first paint already has the color of the first theme", async () => {
  for (const file of ["index.html", "natal.html", "src/client/styles.css"]) {
    expect(await Bun.file(new URL(`../${file}`, import.meta.url)).text()).toContain(CARD_THEMES.natal.page);
  }
  // The home leads with the date coming up: the Worker paints it before the app runs.
  const setup = createEnv();
  const html = await Bun.file(new URL("../index.html", import.meta.url)).text();
  // Like the assets binding: the file's ETag, and a 304 when the browser sends it back.
  setup.env.ASSETS = {
    fetch: async (request: Request) =>
      request.headers.has("if-none-match")
        ? new Response(null, { status: 304 })
        : new Response(html, { headers: { "content-type": "text/html", etag: '"file"' } }),
  } as never;
  const answer = await worker.fetch(
    new Request("https://holocard.test/", { headers: { "if-none-match": '"file"' } }),
    setup.env,
    context,
  );
  // Yesterday's paint is never revalidated: a full page, without the file's ETag.
  expect([answer.status, answer.headers.get("etag")]).toEqual([200, null]);
  const home = await answer.text();
  const first = themeOrder()[0]!;
  expect(home).toContain(`<meta name="theme-color" content="${CARD_THEMES[first].page}" />`);
  expect(home).toContain(`<style>:root{--page:${CARD_THEMES[first].page};`);
  expect(home).toContain(`href="/exemplos/${themeAnimal(first).file}.webp" as="image"`);
});

describe("creating from the site", () => {
  test("with nothing written, the phrase of the theme is published", async () => {
    for (const theme of Object.keys(CARD_THEMES) as CardTheme[]) {
      const message = phraseOf(theme, " \n ");
      const { status, card } = await post(createEnv(), { theme, message });
      expect(status).toBe(201);
      expect(card.manifest.message).toBe(CARD_THEMES[theme].example);
    }
    expect(phraseOf("natal", " Oi, vó! ")).toBe("Oi, vó!");
    // Only the site fills it in: the API still asks for the words.
    expect((await post(createEnv(), { theme: "natal", message: "" })).status).toBe(400);
  });

  test("publishes the words as they were written, without the text model", async () => {
    const setup = createEnv();
    const message = 'Vó, "te amo" <3\nAté dia 24!';
    const { status, card } = await post(setup, {
      theme: "aniversario",
      message: `  ${message.replace("\n", "\r\n")} `, // how browsers send line breaks
      signature: "Ju",
      from: "home",
    });
    expect(status).toBe(201);
    expect(card.manifest).toEqual(themedManifest("aniversario", { message, signature: "Ju" }));
    expect(models(setup)).toEqual(["moderation-model"]);
    expect(setup.objects.get(`cards/${card.id}/index.html`)).toContain("Vó, &quot;te amo&quot; &lt;3\nAté dia 24!");
    expect(JSON.parse(events(setup.db, "card_created")[0]?.dims ?? "")).toEqual({
      from: "home",
      theme: "aniversario",
    });
  });

  test("the title the person wrote is checked before it is public", async () => {
    const setup = createEnv({
      moderate: ({ input }) => ({
        response: { category: JSON.stringify(input.messages[1]).includes("Ofensa") ? "hate" : "none" },
      }),
    });
    expect((await post(setup, { theme: "amor", message: "Oi", title: "Ofensa" })).status).toBe(422);
    expect(setup.objects.size).toBe(0);
  });

  test("refuses what is not on the list or does not fit the card", async () => {
    const setup = createEnv();
    const refused: Array<Record<string, string>> = [
      { theme: "halloween", message: "Oi" },
      { theme: "toString", message: "Oi" },
      { theme: "", message: "Oi" },
      { theme: "natal", message: "   " },
      { theme: "amor", prompt: "Um pedido para a IA, com tema" },
      { theme: "natal", message: "a".repeat(321) },
      { theme: "natal", message: "Oi", title: "a".repeat(61) },
      { theme: "natal", message: "Oi", signature: "a".repeat(61) },
      { theme: "natal", message: "Oi", password: "curta" },
      { theme: "natal", message: "Oi", password: "" },
      { theme: "natal", message: "Oi", consent: "" },
    ];
    for (const fields of refused) expect((await post(setup, fields)).status).toBe(400);
    expect(setup.aiCalls).toHaveLength(0);
  });

  test("without a password only the edit token opens the card, until one is set", async () => {
    const setup = createEnv();
    const { card } = await post(setup, { theme: "natal", message: "Oi" });
    const call = async (path: string, method: string, token: string, body: unknown) =>
      (
        await worker.fetch(
          new Request(`https://holocard.test${path}`, {
            method,
            headers: { "x-edit-token": token },
            body: JSON.stringify(body),
          }),
          setup.env,
          context,
        )
      ).status;
    const open = (password: string) => call("/api/cards/open", "POST", "", { url: card.url, password });

    const { password_hash, password_salt } = setup.db.query("SELECT * FROM cards").get() as Record<string, string>;
    for (const guess of ["", "undefined", "null", card.editToken]) {
      expect(await passwordMatches(guess, password_hash ?? null, password_salt ?? null)).toBe(false);
    }
    expect(await open("undefined")).toBe(401);

    const path = `/api/cards/${card.id}/password`;
    expect(await call(path, "PUT", "outra-chave", { password: "senha-nova" })).toBe(401);
    expect(await call(path, "PUT", card.editToken, { password: "curta" })).toBe(400);
    expect(await call(path, "PUT", card.editToken, { password: "senha-nova" })).toBe(200);
    expect(await open("senha-nova")).toBe(200);
  });

  test("a prompt with no theme still goes through the text model", async () => {
    const setup = createEnv();
    const { status, card } = await post(setup, {
      prompt: "Um abraço para a família toda",
      password: "senha-de-teste",
    });
    expect(status).toBe(201);
    expect(card.manifest.title).toBe("Texto da IA");
    expect(models(setup)).toEqual(["text-model", "moderation-model"]);
  });
});
