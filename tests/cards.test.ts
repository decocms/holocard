import { describe, expect, jest, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import {
  createCard,
  reviseCard,
  setSocialImage,
  updateCardManifest,
  updateCardSlug,
} from "../src/worker/cards";

const input = {
  prompt: "Vó, a senhora é o coração desta casa. Um beijo enorme.",
  password: "senha-de-teste",
  consent: true,
  photo: PHOTO,
  contentType: "image/jpeg" as const,
  origin: "https://holocard.test",
};

describe("AI fallback", () => {
  // What a reasoning model returns when max_tokens runs out before the answer.
  const truncated = () => ({ choices: [{ message: { content: null } }] }) as never;

  test("creation keeps the person's words and records the fallback", async () => {
    const { env, db } = createEnv({ write: truncated });
    const card = await createCard(env, input);
    expect(card.manifest.message).toContain("Um beijo enorme");
    expect(events(db, "ai_fallback")).toHaveLength(1);
  });

  test("does not wait forever for a model that never answers", async () => {
    const { env } = createEnv({ write: () => new Promise(() => undefined) as never });
    jest.useFakeTimers();
    try {
      const creation = createCard(env, input);
      for (let turn = 0; turn < 50; turn++) await Promise.resolve();
      jest.advanceTimersByTime(25_000);
      expect((await creation).manifest.message).toContain("Um beijo enorme");
    } finally {
      jest.useRealTimers();
    }
  });

  test("a failed revision leaves the card and its revisions untouched", async () => {
    const { env, db } = createEnv({ write: truncated });
    const card = await createCard(env, input);
    const revision = reviseCard(env, {
      id: card.id,
      instruction: "deixa mais curto",
      origin: input.origin,
      editToken: card.editToken,
    });
    expect(revision).rejects.toThrow("o ajuste não foi gasto");
    await revision.catch(() => undefined);
    const row = db.query("SELECT revision_count, manifest_json FROM cards").get() as {
      revision_count: number;
      manifest_json: string;
    };
    expect(row.revision_count).toBe(0);
    expect(JSON.parse(row.manifest_json)).toEqual(card.manifest);
  });
});

describe("moderation", () => {
  const answers: Record<string, () => unknown> = {
    "the check is down": () => {
      throw new Error("offline");
    },
    "the model refuses": () => ({ response: "I can't help with that." }),
    "the answer is unknown": () => ({ response: { category: "maybe" } }),
    "the answer is empty": () => ({}),
  };
  for (const [name, moderate] of Object.entries(answers)) {
    test(`publishes nothing when ${name}`, async () => {
      const { env, db, objects } = createEnv({ moderate });
      const error = await createCard(env, input).catch((cause) => cause);
      expect(error.status).toBe(503);
      expect(error.message).toContain("Nada foi publicado");
      expect(objects.size).toBe(0);
      expect(db.query("SELECT id FROM cards").all()).toEqual([]);
    });
  }

  test("sends the photo and the words that will be public", async () => {
    const { env, aiCalls } = createEnv();
    await createCard(env, { ...input, signature: "Com amor, Ju" });
    const sent = JSON.stringify(aiCalls.at(-1)?.input.messages[1]?.content);
    expect(sent).toContain("data:image/jpeg;base64,");
    expect(sent).toContain("Texto da IA");
    expect(sent).toContain("Com amor, Ju");
  });

  test("at its daily cap nothing is published and the check is not called", async () => {
    const { env, db, aiCalls } = createEnv();
    env.DAILY_MODERATION_LIMIT = "0" as never;
    const error = await createCard(env, input).catch((cause) => cause);
    expect(error.status).toBe(503);
    expect(aiCalls.some((call) => call.model === "moderation-model")).toBe(false);
    expect(db.query("SELECT id FROM cards").all()).toEqual([]);
  });

  test("every later edit is checked too, and a blocked one changes nothing", async () => {
    let category = "none";
    const { env, db, objects } = createEnv({ moderate: () => ({ response: { category } }) });
    const card = await createCard(env, input);
    const before = db.query("SELECT * FROM cards").get();
    const keys = [...objects.keys()];
    category = "hate";
    const edit = { id: card.id, origin: input.origin, editToken: card.editToken };
    const attempts = [
      reviseCard(env, { ...edit, instruction: "muda o tom" }),
      updateCardManifest(env, { ...edit, manifest: { ...card.manifest, title: "Outro título" } }),
      updateCardSlug(env, { ...edit, slug: "outro-endereco" }),
      setSocialImage(env, card.id, card.editToken, PHOTO, input.origin),
    ];
    for (const attempt of attempts) {
      expect((await attempt.catch((cause) => cause)).status).toBe(422);
    }
    expect(db.query("SELECT * FROM cards").get()).toEqual(before);
    expect([...objects.keys()]).toEqual(keys);
    expect(events(db, "moderation_block")).toHaveLength(4);

    // A change of color has no new words, so it does not spend a check.
    const recolored = { ...card.manifest, accent: "mint" };
    expect((await updateCardManifest(env, { ...edit, manifest: recolored })).manifest.accent).toBe("mint");
  });
});
