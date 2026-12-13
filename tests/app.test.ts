import { describe, expect, test } from "bun:test";
import { createEnv, events, PHOTO } from "./harness";

const { default: worker } = await import("../src/worker/index");

function client(setup = createEnv()) {
  const pending: Array<Promise<unknown>> = [];
  const context = { waitUntil: (work: Promise<unknown>) => pending.push(work), passThroughOnException() {} };
  return {
    ...setup,
    async request(path: string, init?: RequestInit) {
      const response = await worker.fetch(
        new Request(`https://holocard.test${path}`, init),
        setup.env,
        context as unknown as ExecutionContext,
      );
      await Promise.all(pending);
      return response;
    },
  };
}

function cardForm(fields: Record<string, string> = {}) {
  const form = new FormData();
  form.set("photo", new File([PHOTO], "photo.jpg", { type: "image/jpeg" }));
  const values = { prompt: "Um abraço para a família toda", password: "senha-de-teste", consent: "yes", ...fields };
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return { method: "POST", body: form };
}

async function create(app: ReturnType<typeof client>, fields?: Record<string, string>) {
  const response = await app.request("/api/cards", cardForm(fields));
  expect(response.status).toBe(201);
  return ((await response.json()) as { card: { id: string; slug: string; editToken: string } }).card;
}

async function mcp(app: ReturnType<typeof client>, name: string, args: Record<string, unknown> = {}) {
  const response = await app.request("/mcp", {
    method: "POST",
    headers: { authorization: "Bearer test-token" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
  });
  // biome-ignore lint/suspicious/noExplicitAny: each tool has its own shape.
  return (await response.json()) as any;
}

globalThis.fetch = (async () =>
  new Response(PHOTO, { headers: { "content-type": "image/jpeg" } })) as unknown as typeof fetch;

describe("privacy", () => {
  test("needs the adult confirmation on the site and over MCP", async () => {
    const app = client();
    const response = await app.request("/api/cards", cardForm({ consent: "" }));
    expect(response.status).toBe(400);
    const answer = await mcp(app, "create_card", {
      imageUrl: "https://images.test/a.jpg",
      prompt: "Um abraço para todos",
      password: "senha-de-teste",
    });
    expect(answer.error.message).toContain("maior de 18");
    expect(app.aiCalls).toHaveLength(0);
  });

  test("new addresses end in random characters and stay out of search engines", async () => {
    const app = client();
    const [first, second] = [await create(app), await create(app)];
    expect(first.slug).toMatch(/^texto-da-ia-[0-9a-f]{8}$/);
    expect(second.slug).not.toBe(first.slug);
    const page = await app.request(`/${first.slug}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("x-robots-tag")).toBe("noindex");
    expect(page.headers.get("cache-control")).toContain("s-maxage=300");
  });

  test("addresses from before the random ending, and their aliases, still open", async () => {
    const app = client();
    const card = await create(app);
    app.db.run("UPDATE cards SET slug = 'feliz-aniversario' WHERE id = ?", [card.id]);
    expect((await app.request("/feliz-aniversario")).status).toBe(200);
    app.db.run("INSERT INTO card_slug_aliases VALUES ('parabens', ?, '')", [card.id]);
    const alias = await app.request("/parabens");
    expect(alias.status).toBe(301);
    expect(alias.headers.get("location")).toEndWith("/feliz-aniversario");
  });
});
