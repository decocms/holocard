// In-memory stand-ins for the Worker bindings: real SQLite with the real
// migrations, a Map for R2, and a scripted AI. No network, no paid calls.
import { Database } from "bun:sqlite";
import { readdirSync, readFileSync } from "node:fs";
import { mock } from "bun:test";

mock.module("../src/worker/mcp-resources", () => ({
  MCP_APP_MIME: "text/html",
  RESOURCES: [],
  readResource: () => null,
}));

mock.module("cloudflare:workers", () => ({
  WorkflowEntrypoint: class {
    constructor(
      _context: unknown,
      public env: Env,
    ) {}
  },
}));

type AiCall = { model: string; input: { messages: Array<{ role: string; content: unknown }> } };

export const MANIFEST = {
  version: 1,
  locale: "pt-BR",
  template: "aurora",
  accent: "rose",
  customColor: "#e72e83",
  frame: "silver",
  pattern: "none",
  title: "Texto da IA",
  message: "Mensagem escrita pela IA para o cartão.",
  signature: "",
  occasion: "Para você",
  photoHeight: 56,
  photoPositionX: 50,
  photoPositionY: 50,
};

export const approve = () => ({ response: { category: "none" } });
export const writeCard = () => ({ response: JSON.stringify(MANIFEST) });

export function createEnv({ write = writeCard, moderate = approve as (call: AiCall) => unknown } = {}) {
  const db = new Database(":memory:");
  db.run("PRAGMA foreign_keys = ON");
  const migrations = new URL("../migrations/", import.meta.url).pathname;
  for (const file of readdirSync(migrations).sort()) db.run(readFileSync(migrations + file, "utf8"));

  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: db.query(sql).run(...(args as never[])).changes } }),
  });
  const objects = new Map<string, unknown>();
  const metadata = new Map<string, unknown>();
  const aiCalls: AiCall[] = [];
  const env = {
    PUBLIC_ORIGIN: "https://holocard.test",
    CREATE_MODEL: "text-model",
    REVISION_MODEL: "text-model",
    DAILY_CREATE_LIMIT: "20",
    DAILY_AI_LIMIT: "3000",
    MODERATION_MODEL: "moderation-model",
    DAILY_MODERATION_LIMIT: "5000",
    MCP_AUTH_TOKEN: "test-token",
    DB: {
      prepare: (sql: string) => statement(sql),
      batch: async (list: Array<{ run: () => Promise<unknown> }>) => {
        const results = [];
        for (const item of list) results.push(await item.run());
        return results;
      },
    },
    CARDS: {
      put: async (key: string, value: unknown, options?: { httpMetadata?: unknown }) => {
        objects.set(key, value);
        metadata.set(key, options?.httpMetadata);
      },
      get: async (key: string) =>
        objects.has(key)
          ? {
              body: objects.get(key),
              httpEtag: '"etag"',
              httpMetadata: metadata.get(key),
              writeHttpMetadata: () => undefined,
              json: async () => JSON.parse(String(objects.get(key))),
            }
          : null,
      list: async ({ prefix = "" } = {}) => ({
        objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })),
      }),
      delete: async (keys: string | string[]) => {
        for (const key of [keys].flat()) objects.delete(key);
      },
    },
    ASSETS: { fetch: async (request: Request) => new Response(`asset ${new URL(request.url).pathname}`) },
    EVENTS_LIMITER: { limit: async () => ({ success: true }) },
    AI: {
      run: async (model: string, input: AiCall["input"]) => {
        aiCalls.push({ model, input });
        return model === "moderation-model" ? moderate({ model, input }) : write();
      },
    },
  } as unknown as Env;
  return { env, db, objects, aiCalls };
}

Object.assign(globalThis, {
  caches: {
    open: async () => ({ match: async () => undefined, put: async () => undefined, delete: async () => true }),
  },
});

export const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer;

export const events = (db: Database, name: string) =>
  db.query("SELECT path, value, dims FROM events WHERE name = ? ORDER BY id").all(name) as Array<{
    path: string | null;
    value: number;
    dims: string | null;
  }>;
