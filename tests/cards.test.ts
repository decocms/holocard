import { describe, expect, jest, test } from "bun:test";
import { approve, createEnv, events, PHOTO } from "./harness";
import {
  createCard,
  deleteCard,
  refreshCardHtml,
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

  test("logs never quote the model's answer, which can repeat the person's words", async () => {
    const lines: string[] = [];
    const real = console.error;
    console.error = (...parts: unknown[]) => void lines.push(parts.join(" "));
    try {
      const { env } = createEnv({ write: () => ({ response: "Querida" }), moderate: () => ({ response: "Querida" }) });
      await createCard(env, input).catch(() => undefined);
    } finally {
      console.error = real;
    }
    expect(lines).toHaveLength(2);
    expect(lines.join()).not.toContain("Querida");
    expect(lines.join()).toContain("SyntaxError");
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

describe("overlapping requests", () => {
  type Card = Awaited<ReturnType<typeof createCard>>;
  type Setup = ReturnType<typeof createEnv>;
  const edit = (card: Card) => ({ id: card.id, origin: input.origin, editToken: card.editToken });

  // Runs `slow` and, while it waits for its check, runs `meanwhile` to the end.
  async function overlap(
    slow: (env: Env, card: Card) => Promise<unknown>,
    meanwhile: (env: Env, card: Card) => Promise<unknown>,
  ) {
    let hold: ((answer: unknown) => void) | undefined;
    let holding = false;
    const setup: Setup = createEnv({
      moderate: () => {
        if (!holding) return approve();
        holding = false;
        return new Promise((resolve) => {
          hold = resolve;
        });
      },
    });
    const card = await createCard(setup.env, input);
    holding = true;
    const pending = slow(setup.env, card).catch((cause) => cause);
    while (!hold) await new Promise((resolve) => setTimeout(resolve, 0));
    await meanwhile(setup.env, card);
    hold(approve());
    return { ...setup, card, result: (await pending) as { status?: number; manifest?: Card["manifest"] } };
  }

  const revise = (env: Env, card: Card) => reviseCard(env, { ...edit(card), instruction: "muda o tom" });
  const retitle = (title: string) => (env: Env, card: Card) =>
    updateCardManifest(env, { ...edit(card), manifest: { ...card.manifest, title } });
  const move = (slug: string) => (env: Env, card: Card) => updateCardSlug(env, { ...edit(card), slug });
  const preview = (env: Env, card: Card) =>
    setSocialImage(env, card.id, card.editToken, PHOTO, input.origin);
  const remove = (env: Env, card: Card) => deleteCard(env, edit(card));

  const page = ({ objects, card }: { objects: Map<string, unknown>; card: Card }) =>
    objects.get(`cards/${card.id}/index.html`) as string;

  for (const [name, slow] of Object.entries({ revise, text: retitle("Lento"), slug: move("lento"), preview })) {
    test(`a card deleted during a ${name} check stays deleted`, async () => {
      const { result, objects, db } = await overlap(slow, remove);
      expect(result.status).toBe(404);
      expect([...objects.keys()]).toEqual([]);
      for (const table of ["cards", "card_revisions", "card_slug_aliases"]) {
        expect(db.query(`SELECT * FROM ${table}`).all()).toEqual([]);
      }
    });
  }

  for (const [name, slow] of Object.entries({ slug: move("lento"), preview })) {
    test(`text saved during a ${name} check stays on the page`, async () => {
      const done = await overlap(slow, retitle("Texto novo"));
      expect(page(done)).toContain("Texto novo");
      expect(page(done)).not.toContain("Texto da IA");
      expect(done.result.manifest?.title).toBe("Texto novo");
    });
  }

  test("a new address and a new preview survive a slow text check", async () => {
    const done = await overlap(retitle("Lento"), async (env, card) => {
      await move("novo")(env, card);
      await preview(env, card);
    });
    expect(page(done)).toContain("Lento");
    expect(page(done)).toContain('href="https://holocard.test/novo"');
    expect(page(done)).toContain(`/media/${done.card.id}/social?v=`);
  });

  test("a slow address change keeps every address given in between", async () => {
    const { db, card } = await overlap(move("segundo"), move("primeiro"));
    expect(db.query("SELECT slug FROM cards").get()).toEqual({ slug: "segundo" });
    const aliases = db.query("SELECT slug FROM card_slug_aliases").all() as Array<{ slug: string }>;
    expect(aliases.map(({ slug }) => slug).sort()).toEqual(["primeiro", card.slug].sort());
  });

  test("a revision never replaces text saved while it was being written", async () => {
    const done = await overlap(revise, retitle("Texto novo"));
    expect(done.result.status).toBe(409);
    expect(page(done)).toContain("Texto novo");
    expect(done.db.query("SELECT revision_count AS n FROM cards").get()).toEqual({ n: 0 });
  });

  // The page write itself is slow here: an old page lands after the other request is done.
  async function refreshDuring(meanwhile: (env: Env, card: Card) => Promise<unknown>) {
    const setup = createEnv();
    const card = await createCard(setup.env, input);
    const put = setup.env.CARDS.put.bind(setup.env.CARDS) as (...args: unknown[]) => Promise<never>;
    let release: (() => void) | undefined;
    setup.env.CARDS.put = (async (...args: unknown[]) => {
      if (!release) await new Promise<void>((resolve) => { release = resolve; });
      return put(...args);
    }) as typeof setup.env.CARDS.put;
    const refresh = refreshCardHtml(setup.env, input.origin);
    while (!release) await new Promise((resolve) => setTimeout(resolve, 0));
    await meanwhile(setup.env, card);
    release();
    return { ...setup, card, result: await refresh };
  }

  test("a refresh caught by a deletion leaves no page behind", async () => {
    const { objects, result } = await refreshDuring(remove);
    expect([...objects.keys()]).toEqual([]);
    expect(result.refreshed).toBe(0);
  });

  test("a refresh caught by an edit ends with the edited page", async () => {
    const done = await refreshDuring(retitle("Texto novo"));
    expect(page(done)).toContain("Texto novo");
    expect(page(done)).not.toContain("Texto da IA");
  });

  test("a blocked text is never published next to another edit", async () => {
    const { env, objects } = createEnv({
      moderate: ({ input: sent }) => ({
        response: { category: JSON.stringify(sent.messages[1]).includes("Ofensa") ? "hate" : "none" },
      }),
    });
    const card = await createCard(env, input);
    const recolor = updateCardManifest(env, {
      ...edit(card),
      manifest: { ...card.manifest, accent: "mint" },
    });
    const [blocked] = await Promise.all([
      retitle("Ofensa")(env, card).catch((cause) => cause),
      recolor,
      preview(env, card),
    ]);
    expect(blocked.status).toBe(422);
    expect(page({ objects, card })).not.toContain("Ofensa");
    expect(page({ objects, card })).toContain('data-accent="mint"');
  });
});
