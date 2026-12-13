import { describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";
import { createCard } from "../src/worker/cards";
import { clientAddress, consumeLimit } from "../src/worker/limits";

const from = (ip: string) =>
  clientAddress(new Request("https://holocard.test", { headers: { "cf-connecting-ip": ip } }));

describe("clientAddress", () => {
  test("groups IPv6 by /64 and keeps IPv4 whole", () => {
    expect(from("2804:14c:1:2:aaaa::1")).toBe(from("2804:014c:0001:0002:bbbb:cccc:dddd:eeee"));
    expect(from("2804:14c::1")).toBe(from("2804:14c:0:0:9::"));
    expect(from("2804:14c:1:2::1")).not.toBe(from("2804:14c:1:3::1"));
    expect(from("200.1.2.3")).toBe("200.1.2.3");
    expect(from("::ffff:200.1.2.3")).toBe("200.1.2.3");
  });
});

describe("daily caps", () => {
  test("never lets more than the maximum through, even at once", async () => {
    const { env } = createEnv();
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeLimit(env, "k", 3)));
    expect(results.filter(Boolean)).toHaveLength(3);
  });

  test("at the AI cap the model is not called and the card is still created", async () => {
    const { env, db, aiCalls } = createEnv();
    env.DAILY_AI_LIMIT = "1" as never;
    const input = {
      prompt: "Um abraço apertado em todo mundo aí de casa!",
      password: "senha-de-teste",
      consent: true,
      photo: PHOTO,
      contentType: "image/jpeg" as const,
      origin: "https://holocard.test",
    };
    expect((await createCard(env, input)).manifest.title).toBe("Texto da IA");
    expect((await createCard(env, input)).manifest.message).toContain("abraço apertado");
    expect(aiCalls.filter((call) => call.model === "text-model")).toHaveLength(1);
    expect(events(db, "limit_hit")).toHaveLength(1);
  });
});
