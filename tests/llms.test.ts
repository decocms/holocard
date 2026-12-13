// public/llms.txt is a promise to agents: what it says is checked against the code here.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { readPrefill } from "../src/core/prefill";
import { CARD_THEMES } from "../src/core/themes";
import { CardManifestSchema } from "../src/core/types";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");
const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const doc = file("public/llms.txt");
const context = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;

describe("llms.txt", () => {
  test("lists exactly the themes of the site, with their titles", () => {
    const section = doc.split("## Themes")[1]?.split("\n## ")[0] ?? "";
    const listed = [...section.matchAll(/^- `([^`]+)`.*Title "([^"]+)"$/gm)].map(([, id, title]) => [id, title]);
    expect(listed).toEqual(Object.entries(CARD_THEMES).map(([id, { title }]) => [id, title]));
  });

  test("states the real limits", () => {
    const { title, message, signature } = CardManifestSchema.shape;
    const limit = (name: string) => Number(doc.match(new RegExp(`- ${name}: \\w+, up to (\\d+)`))?.[1]);
    for (const [name, schema] of Object.entries({ phrase: message, title, signature })) {
      expect(schema.safeParse("a".repeat(limit(name))).success).toBe(true);
      expect(schema.safeParse("a".repeat(limit(name) + 1)).success).toBe(false);
    }
    const daily = file("wrangler.jsonc").match(/"DAILY_CREATE_LIMIT": "(\d+)"/)?.[1];
    expect(doc).toContain(`limit of ${daily} cards per day`);
  });

  test("the example link fills the card", () => {
    const link = doc.match(/^https:\/\/holocard\.page\/#tema=\S+$/m)?.[0] ?? "";
    expect(readPrefill(new URL(link).hash)).toEqual({
      theme: "aniversario",
      title: "Feliz aniversário, vó!",
      message: "Hoje o primeiro pedaço é seu.\nA gente chega às 16h!",
      signature: "Com amor, Ju",
    });
  });

  test("the JavaScript one-liner leaves nothing a chat app cuts off", () => {
    const [, find = "", flags] = doc.match(/encodeURIComponent\(value\)\.replace\(\/(.+?)\/(g), \(c\) => "%" \+ c\.charCodeAt\(0\)\.toString\(16\)\.toUpperCase\(\)\)/) ?? [];
    const phrase = "Vó (a *melhor*) d'água! 🎄";
    const encoded = encodeURIComponent(phrase).replace(
      new RegExp(find, flags),
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    expect(encoded).toMatch(/^[\w.~%-]+$/);
    expect(readPrefill(`#frase=${encoded}`)?.message).toBe(phrase);
  });

  test("the example requests create and delete a card, with no browser headers", async () => {
    const { env, db } = createEnv();
    const example = doc.match(/^curl https:\/\/holocard\.page\/api\/cards [\s\S]*?\n```/m)?.[0] ?? "";
    const body = new FormData();
    for (const [, name = "", value = ""] of example.matchAll(/(?:-F|--form-string) '(\w+)=([^']*)'/g)) {
      if (name === "photo") body.set(name, new File([PHOTO], "foto.jpg", { type: "image/jpeg" }));
      else body.set(name, value);
    }
    const created = await worker.fetch(new Request("https://holocard.test/api/cards", { method: "POST", body }), env, context);
    expect(created.status).toBe(201);
    // biome-ignore lint/suspicious/noExplicitAny: the shape is what is being checked.
    const { card } = (await created.json()) as any;
    expect(card.manifest).toMatchObject({
      title: body.get("title"),
      message: body.get("message"),
      signature: body.get("signature"),
      accent: CARD_THEMES.aniversario.accent,
    });
    expect(card.url).toBe(`https://holocard.test/${card.slug}`);
    expect(JSON.parse(events(db, "card_created")[0]?.dims ?? "")).toEqual({ from: "api", theme: "aniversario" });

    const opened = await worker.fetch(
      new Request("https://holocard.test/api/cards/open", {
        method: "POST",
        body: JSON.stringify({ url: card.url, password: body.get("password") }),
      }),
      env,
      context,
    );
    expect(opened.status).toBe(200);

    const header = doc.match(/-H '([\w-]+): EDIT_TOKEN'/)?.[1] ?? "";
    const remove = (key: string) =>
      worker.fetch(
        new Request(`https://holocard.test/api/cards/${card.id}`, { method: "DELETE", headers: { [header]: key } }),
        env,
        context,
      );
    expect((await remove("errada")).status).toBe(401);
    const deleted = await remove(card.editToken);
    expect([deleted.status, await deleted.json()]).toEqual([200, { deleted: true }]);
    expect((await remove(card.editToken)).status).toBe(404);
  });
});

test("a JSON body is a clear 400, not a failure of ours", async () => {
  const response = await worker.fetch(
    new Request("https://holocard.test/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ theme: "natal", message: "Oi" }),
    }),
    createEnv().env,
    context,
  );
  expect(response.status).toBe(400);
  expect(((await response.json()) as { error: string }).error).toContain("multipart/form-data");
});

describe("prefilled link", () => {
  const hash = (fields: Record<string, string>) => `#${new URLSearchParams(fields)}`;

  test("keeps accents, emoji and line breaks, and HTML stays text", () => {
    expect(readPrefill(hash({ frase: "Vó, é já!\r\n🎄 <b>oi</b>", titulo: " <i>Oi</i>\n você " }))).toEqual({
      message: "Vó, é já!\n🎄 <b>oi</b>",
      title: "<i>Oi</i> você",
    });
    expect(readPrefill("#frase=Vó,%20é%20já!%20🎄%20100%25")?.message).toBe("Vó, é já! 🎄 100%");
  });

  test("drops what does not fit and never reads consent or a password", () => {
    const long = { tema: "carnaval", titulo: "a".repeat(61), assina: "a".repeat(61) };
    expect(readPrefill(hash(long))).toBeNull();
    expect(readPrefill(hash({ ...long, frase: "a".repeat(321) }))).toEqual({ messageTooLong: true });
    expect(readPrefill(hash({ tema: "amor", consent: "yes", password: "12345678" }))).toEqual({ theme: "amor" });
    for (const nothing of ["", "#", "#topo", "#tema=toString", "#frase=%20", "#%E0%A4%A"]) {
      expect(readPrefill(nothing)).toBeNull();
    }
  });
});
