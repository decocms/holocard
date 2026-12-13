import { describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import { createCard, reviseCard } from "../src/worker/cards";

const input = {
  prompt: "Vó, a senhora é o coração desta casa. Um beijo enorme.",
  password: "senha-de-teste",
  photo: PHOTO,
  contentType: "image/jpeg" as const,
  origin: "https://holocard.test",
};

describe("AI fallback", () => {
  // What a reasoning model returns when max_tokens runs out before the answer.
  const truncated = () => ({ choices: [{ finish_reason: "length", message: { content: null } }] });

  test("creation keeps the person's words and records the fallback", async () => {
    const { env, db } = createEnv(truncated);
    const card = await createCard(env, input);
    expect(card.manifest.message).toContain("Um beijo enorme");
    expect(events(db, "ai_fallback")).toHaveLength(1);
  });

  test("a failed revision leaves the card and its revisions untouched", async () => {
    const { env, db } = createEnv(truncated);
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
