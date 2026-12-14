import { afterAll, expect, test } from "bun:test";
import { createCard } from "../src/worker/cards";
import { startPix, signPixWebhook, receivePixWebhook } from "../src/worker/pix";
import { createEnv, PHOTO } from "./harness";

const realFetch = globalThis.fetch;
afterAll(() => void (globalThis.fetch = realFetch));

// The webhook lands between two reads of startPix. `at` = which SQL it lands just before.
for (const [name, at] of [["before the expire UPDATE", "UPDATE orders SET status = 'expired'"], ["before the pending SELECT", "SELECT * FROM orders WHERE card_id = ? AND status = 'pending'"], ["before the previous SELECT", "charge_id IS NOT NULL AND status IN"]] as const)
for (const expired of [false, true])
test(`webhook lands ${name}, code ${expired ? "expired" : "valid"}`, async () => {
  const { env, db } = createEnv();
  Object.assign(env, { ABACATEPAY_API_KEY: "k", ABACATEPAY_WEBHOOK_SECRET: "s", SELLER_NAME: "a", SELLER_CNPJ: "b", SELLER_CONTACT: "c" });
  let creates = 0; let charge: any;
  globalThis.fetch = (async (u: string, i: any) => {
    if (!String(u).endsWith("/create")) return Response.json({ data: [{ ...charge, status: "PAID" }] });
    creates++; const d = JSON.parse(i.body).data;
    charge = { id: `c${creates}`, amount: 990, metadata: d.metadata, devMode: true };
    return Response.json({ data: { ...charge, brCode: "X", brCodeBase64: "AAAA", expiresAt: new Date(Date.now() + 1.8e6).toISOString() } });
  }) as any;
  const card = await createCard(env, { prompt: "Oi oi oi oi", consent: true, photo: PHOTO, origin: "https://holocard.test" });
  const req = () => new Request("https://holocard.test/", { headers: { "cf-connecting-ip": "1.1.1.1" } });
  await startPix(env, req(), { id: card.id, editToken: card.editToken });
  if (expired) db.run("UPDATE orders SET expires_at = 1");
  const raw = JSON.stringify({ event: "transparent.completed", devMode: true, data: { transparent: { ...charge, status: "PAID" } } });
  const prepare = env.DB.prepare.bind(env.DB); let done = false;
  (env.DB as any).prepare = (sql: string) => {
    const s: any = prepare(sql);
    if (done || !sql.includes(at)) return s;
    done = true;
    const hook = async () => receivePixWebhook(env, new Request("https://holocard.test/api/pix/webhook", { method: "POST", body: raw, headers: { "x-webhook-secret": "s", "x-webhook-signature": await signPixWebhook(raw) } }), "https://holocard.test");
    return { bind: (...a: unknown[]) => { const b = s.bind(...a); return { run: async () => (await hook(), b.run()), first: async () => (await hook(), b.first()), all: async () => (await hook(), b.all()) }; } };
  };
  const answer = await startPix(env, req(), { id: card.id, editToken: card.editToken });
  expect(creates).toBe(1);
  expect(answer.paid).toBe(db.query("SELECT 1 FROM orders WHERE status = 'paid'").get() !== null);
});
