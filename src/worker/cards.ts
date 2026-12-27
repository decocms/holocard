import { track } from "./track";
import { renderCardDocument, slugify } from "@/core/card";
import type { CardTheme } from "@/core/themes";
import { type CardManifest, CardManifestSchema, INVALID_KEY, type PublicCard, type StoredCard } from "@/core/types";
import { createManifest, moderate, type PublishedContent, reviseManifest } from "./ai";
import { hashPassword, passwordMatches, randomToken, sha256, tokenMatches } from "./auth";
import { hybridHtml, hybridKeys } from "./hibrido";
import { clientAddress, consumeLimit, refundLimit } from "./limits";

// Short at the edge: a purge only reaches one data center, so this is how long a
// deleted card can outlive its deletion elsewhere.
export const CARD_CACHE_CONTROL = "public, max-age=300, s-maxage=300";
export const CARD_CACHE_NAME = "holocard-v2";

// Addresses the site itself answers.
const RESERVED_SLUGS = ["natal", "index", "api", "mcp", "media", "assets", "denunciar", "e", "caixinha", "profissional", "termos", "privacidade", "reembolso", "animais", "hibrido"];

export interface CardRow {
  id: string;
  slug: string;
  edit_token_hash: string;
  manifest_json: string;
  photo_key: string;
  social_key: string | null;
  password_hash: string | null;
  password_salt: string | null;
  revision_count: number;
  created_at: string;
  updated_at: string;
  /** 1 when an order of this card is paid. */
  paid: number;
}

export class HttpError extends Error {
  constructor(
    public readonly status: 400 | 401 | 402 | 404 | 409 | 413 | 422 | 429 | 500 | 503,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Runs one creation against the visitor's daily limit. A failure on our side gives
 * the use back; a separate cap on attempts keeps the retries bounded.
 */
export async function withCreateLimit<T>(env: Env, request: Request, create: () => Promise<T>): Promise<T> {
  const limit = Number.parseInt(env.DAILY_CREATE_LIMIT, 10) || 20;
  const key = await sha256(`${env.RATE_LIMIT_SALT ?? "holocard-local"}:${clientAddress(request)}`);
  const allowed =
    (await consumeLimit(env, `attempt:${key}`, limit * 2)) && (await consumeLimit(env, key, limit));
  if (!allowed) {
    await track(env, "limit_hit", { dims: { limit: "create" } });
    throw new HttpError(429, `Limite diário de ${limit} cartões atingido. Tente amanhã.`);
  }
  try {
    return await create();
  } catch (error) {
    if (!(error instanceof HttpError) || error.status >= 500) await refundLimit(env, key);
    throw error;
  }
}

export async function consumeUnlockLimit(env: Env, request: Request, slug: string): Promise<void> {
  const key = await sha256(
    `${env.RATE_LIMIT_SALT ?? "holocard-local"}:unlock:${slug}:${clientAddress(request)}`,
  );
  if (!(await consumeLimit(env, key, 12, "hour"))) {
    throw new HttpError(429, "Muitas tentativas. Aguarde uma hora e tente novamente.");
  }
}

/** Edits call paid checks, so they have their own daily limit per visitor. */
export async function consumeEditLimit(env: Env, request: Request): Promise<void> {
  const key = await sha256(
    `${env.RATE_LIMIT_SALT ?? "holocard-local"}:edit:${clientAddress(request)}`,
  );
  if (await consumeLimit(env, key, 60)) return;
  await track(env, "limit_hit", { dims: { limit: "edit" } });
  throw new HttpError(429, "Você já fez muitas mudanças hoje. Tente de novo amanhã.");
}

/** Nothing becomes public without passing here. Throws unless explicitly approved. */
async function requireSafeContent(
  env: Env,
  stage: "create" | "revise" | "update" | "slug" | "social",
  content: PublishedContent,
): Promise<void> {
  // Edits stop at 80% of the daily checks: the rest is kept for new cards.
  const verdict = await moderate(env, content, stage === "create" ? 1 : 0.8);
  if (verdict === "approved") return;
  if (verdict === "capped") {
    await track(env, "limit_hit", { dims: { limit: "moderation" } });
    throw new HttpError(
      503,
      "Chegamos ao limite de cartões de hoje. Nada foi publicado. Tente de novo amanhã.",
    );
  }
  if (verdict === "unavailable") {
    await track(env, "moderation_unavailable", { dims: { stage } });
    throw new HttpError(
      503,
      "Não conseguimos conferir a imagem e o texto agora. Nada foi publicado. Espere um minuto e tente de novo.",
    );
  }
  await track(env, "moderation_block", { dims: { stage, category: verdict.blocked } });
  throw new HttpError(
    422,
    "Não podemos publicar essa imagem ou esse texto. Troque o que puder ofender ou expor alguém e tente de novo.",
  );
}

function publishedText({ occasion, title, message, signature, pix, links, proPix, services }: CardManifest): string {
  return [
    occasion,
    title,
    message,
    signature,
    pix?.name,
    ...(links ?? []).map(({ value }) => value),
    proPix?.name,
    ...(services ?? []).flatMap(({ title, items }) => [title, ...items]),
  ]
    .filter(Boolean)
    .join("\n");
}

/** The history never holds a Pix key, so a key the person replaced is gone from the site. */
function historyJson(manifest: CardManifest): string {
  return JSON.stringify({ ...manifest, pix: undefined, proPix: undefined });
}

function isCaixinha(row: CardRow): boolean {
  return Boolean(CardManifestSchema.parse(JSON.parse(row.manifest_json)).pix);
}

/** Looks at the bytes: names and content-type headers are only claims. */
export function requireJpeg(bytes: ArrayBuffer): void {
  const [first, second, third] = new Uint8Array(bytes.slice(0, 3));
  if (first !== 0xff || second !== 0xd8 || third !== 0xff) {
    throw new HttpError(400, "Envie a foto em JPG.");
  }
}

export async function createCard(
  env: Env,
  input: {
    prompt: string;
    signature?: string;
    /** Without one, only the edit token returned here can change the card. */
    password?: string;
    /** The person said they are an adult and may publish this photo. */
    consent: boolean;
    /** JPEG only: other formats can carry frames the photo check never sees. */
    photo: ArrayBuffer;
    origin: string;
    /** Where the creation started, for the funnel. */
    from?: string;
    /** Started on /natal: the card gets the Christmas look. */
    christmas?: boolean;
    /** Words and look already chosen by the person: published as they are, no text model. */
    manifest?: CardManifest;
    /** For the funnel. */
    theme?: CardTheme | "caixinha" | "profissional";
    /** For the funnel: "own" photo or the "animal" of the theme or job. */
    picture?: string;
  },
): Promise<PublicCard & { editToken: string }> {
  if (!input.consent) {
    throw new HttpError(400, `Confirme que você é maior de 18 e pode publicar ${input.picture === "animal" ? "este cartão" : "esta foto"}.`);
  }
  requireJpeg(input.photo);
  const manifest =
    input.manifest ?? (await createManifest(env, input.prompt, input.signature, input.christmas));
  await requireSafeContent(env, "create", {
    text: publishedText(manifest),
    image: input.photo,
    caixinha: Boolean(manifest.pix),
    profissional: Boolean(manifest.links),
  });
  const id = crypto.randomUUID();
  const editToken = randomToken();
  const editTokenHash = await sha256(editToken);
  const passwordRecord = await hashPassword(input.password || randomToken());
  // The random ending keeps a family card from being found by guessing "feliz-natal".
  const slug = `${slugify(manifest.title)}-${crypto.randomUUID().slice(0, 8)}`;
  const photoKey = `cards/${id}/photo.jpg`;
  const now = new Date().toISOString();

  await env.CARDS.put(photoKey, input.photo, {
    httpMetadata: {
      contentType: "image/jpeg",
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: { cardId: id, kind: "photo" },
  });

  try {
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO cards
          (id, slug, edit_token_hash, password_hash, password_salt, manifest_json, photo_key, revision_count, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).bind(
        id,
        slug,
        editTokenHash,
        passwordRecord.hash,
        passwordRecord.salt,
        JSON.stringify(manifest),
        photoKey,
        now,
        now,
      ),
      env.DB.prepare(
        `INSERT INTO card_revisions
          (card_id, revision_number, instruction, manifest_json, created_at)
         VALUES (?, 0, ?, ?, ?)`,
      ).bind(id, input.prompt, historyJson(manifest), now),
    ]);
    const row = await getCardRowById(env, id);
    if (!row) throw new Error("Card insert did not persist");
    await publishCard(env, row, input.origin);
    await track(env, "card_created", {
      dims: {
        from: input.from ?? "unknown",
        ...(input.theme && { theme: input.theme }),
        ...(input.picture && { picture: input.picture }),
      },
    });
    return { ...toPublicCard(row, input.origin), editToken };
  } catch (error) {
    await removeCard(env, id, photoKey);
    throw error;
  }
}

export async function setSocialImage(
  env: Env,
  id: string,
  editToken: string,
  image: ArrayBuffer,
  origin: string,
  ownerOverride = false,
): Promise<PublicCard> {
  const row = ownerOverride
    ? await getCardRowById(env, id)
    : await requireEditableCard(env, id, editToken);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  await requireSafeContent(env, "social", { image, caixinha: isCaixinha(row) });
  const socialKey = `cards/${id}/social.jpg`;
  await env.CARDS.put(socialKey, image, {
    httpMetadata: {
      contentType: "image/jpeg",
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: { cardId: id, kind: "social" },
  });
  const now = new Date().toISOString();
  const result = await env.DB.prepare("UPDATE cards SET social_key = ?, updated_at = ? WHERE id = ?")
    .bind(socialKey, now, id)
    .run();
  if (result.meta.changes !== 1) {
    await env.CARDS.delete(socialKey);
    throw new HttpError(404, "Cartão não encontrado.");
  }
  return toPublicCard(await publishFresh(env, id, origin), origin);
}

export async function reviseCard(
  env: Env,
  input: {
    id: string;
    instruction: string;
    origin: string;
    editToken?: string;
    ownerOverride?: boolean;
  },
): Promise<PublicCard> {
  const row = await getCardRowById(env, input.id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!input.ownerOverride && !(await canEditCard(env, row, input.editToken ?? null))) {
    throw new HttpError(401, INVALID_KEY);
  }
  if (row.revision_count >= 2) throw new HttpError(409, "Este cartão já usou as duas revisões.");

  const current = CardManifestSchema.parse(JSON.parse(row.manifest_json));
  const manifest = await reviseManifest(env, current, input.instruction);
  if (!manifest) {
    throw new HttpError(
      503,
      "Não conseguimos reescrever agora. Seu cartão continua igual e o ajuste não foi gasto. Tente de novo mais tarde ou edite o texto direto no cartão.",
    );
  }
  manifest.finishes = current.finishes;
  manifest.pix = current.pix;
  manifest.links = current.links;
  manifest.proPix = current.proPix;
  manifest.services = current.services;
  // The model only knows the older templates: here it changes the words, not the look.
  if (current.template === "azulejo" || current.template === "hibrido") {
    const { template, accent, customColor, frame, pattern, photoHeight, photoPositionX, photoPositionY } = current;
    Object.assign(manifest, { template, accent, customColor, frame, pattern, photoHeight, photoPositionX, photoPositionY });
  }
  // On a caixinha or a cartão profissional these are who it is and their job: only the person changes them.
  if (current.pix || current.links) Object.assign(manifest, { title: current.title, occasion: current.occasion });
  await requireSafeContent(env, "revise", {
    text: publishedText(manifest),
    caixinha: Boolean(manifest.pix),
    profissional: Boolean(manifest.links),
  });
  const revisionNumber = row.revision_count + 1;
  const now = new Date().toISOString();

  const result = await env.DB.prepare(
    `UPDATE cards
     SET manifest_json = ?, revision_count = revision_count + 1, updated_at = ?
     WHERE id = ? AND revision_count = ? AND manifest_json = ?`,
  )
    .bind(JSON.stringify(manifest), now, row.id, row.revision_count, row.manifest_json)
    .run();
  if (result.meta.changes !== 1) {
    if (!(await getCardRowById(env, row.id))) throw new HttpError(404, "Cartão não encontrado.");
    throw new HttpError(409, "O cartão mudou enquanto a IA escrevia. O ajuste não foi gasto. Atualize e tente novamente.");
  }
  await env.DB.prepare(
    `INSERT INTO card_revisions
      (card_id, revision_number, instruction, manifest_json, created_at)
     SELECT id, ?, ?, ?, ? FROM cards WHERE id = ?`,
  )
    .bind(revisionNumber, input.instruction, historyJson(manifest), now, row.id)
    .run();
  return toPublicCard(await publishFresh(env, row.id, input.origin), input.origin);
}

export async function updateCardManifest(
  env: Env,
  input: {
    id: string;
    manifest: unknown;
    origin: string;
    editToken?: string;
    ownerOverride?: boolean;
  },
): Promise<PublicCard> {
  const row = await getCardRowById(env, input.id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!input.ownerOverride && !(await canEditCard(env, row, input.editToken ?? null))) {
    throw new HttpError(401, INVALID_KEY);
  }
  // An edit over MCP never carries a new Pix key: that takes an edit token.
  const sent = input.ownerOverride ? { ...(input.manifest as object), pix: undefined, proPix: undefined } : input.manifest;
  const parsed = CardManifestSchema.safeParse(sent);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.path[0] === "pix" || parsed.error.issues[0]?.path[0] === "proPix"
        ? "Confira a chave Pix e o nome de quem recebe."
        : "O cartão contém campos inválidos.",
    );
  }
  const manifest = parsed.data;
  const current = CardManifestSchema.parse(JSON.parse(row.manifest_json));
  // A cartão híbrido stays one, and no other card becomes one: its page locks the photo until it is paid.
  if (manifest.template === "hibrido" || current.template === "hibrido") manifest.template = current.template;
  if (manifest.finishes?.length && !row.paid) {
    throw new HttpError(402, "Os acabamentos extras são liberados depois do Pix.");
  }
  // Left out (MCP, an editor from before this field) means unchanged.
  manifest.finishes ??= current.finishes;
  if (manifest.pix && !current.pix) {
    throw new HttpError(400, "Para receber Pix, faça uma caixinha nova em holocard.page/caixinha.");
  }
  manifest.pix ??= current.pix;
  if (manifest.links && !current.links) {
    throw new HttpError(400, "Para ter os botões de contato, faça um cartão novo em holocard.page/profissional.");
  }
  manifest.links ??= current.links;
  if ((manifest.proPix || manifest.services?.length) && !manifest.links) {
    throw new HttpError(400, "Pix e lista de serviços são só do cartão profissional, em holocard.page/profissional.");
  }
  // Left out means unchanged; null (or no groups) takes it off.
  if (manifest.proPix === undefined) manifest.proPix = current.proPix;
  if (manifest.services === undefined) manifest.services = current.services;
  if (!manifest.proPix) delete manifest.proPix;
  if (!manifest.services?.length) delete manifest.services;
  const text = publishedText(manifest);
  if (text !== publishedText(current)) {
    await requireSafeContent(env, "update", { text, caixinha: Boolean(manifest.pix), profissional: Boolean(manifest.links) });
  }
  const now = new Date().toISOString();
  // The manifest is replaced whole, so what goes public is exactly what was approved.
  // The check above can take seconds: a change saved meanwhile, such as a new Pix key, must win.
  const result = await env.DB.prepare(
    "UPDATE cards SET manifest_json = ?, updated_at = ? WHERE id = ? AND manifest_json = ?",
  )
    .bind(JSON.stringify(manifest), now, row.id, row.manifest_json)
    .run();
  if (result.meta.changes !== 1) {
    if (!(await getCardRowById(env, row.id))) throw new HttpError(404, "Cartão não encontrado.");
    throw new HttpError(
      409,
      "Este cartão foi mudado em outro lugar enquanto você salvava. O que você mudou ainda não foi salvo. Toque em salvar de novo.",
    );
  }
  return toPublicCard(await publishFresh(env, row.id, input.origin), input.origin);
}

export async function updateCardSlug(
  env: Env,
  input: {
    id: string;
    slug: string;
    origin: string;
    editToken?: string;
    ownerOverride?: boolean;
  },
): Promise<PublicCard> {
  const row = await getCardRowById(env, input.id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!input.ownerOverride && !(await canEditCard(env, row, input.editToken ?? null))) {
    throw new HttpError(401, INVALID_KEY);
  }
  let words = slugify(input.slug);
  if (words === row.slug) return toPublicCard(row, input.origin);
  let nextSlug = words;
  const caixinha = isCaixinha(row);
  // A cartão profissional counts even without a Pix: it can gain one by an edit at any time.
  if (caixinha || CardManifestSchema.parse(JSON.parse(row.manifest_json)).links) {
    // Nobody picks the whole address of a page that collects money: otherwise the link of a
    // deleted caixinha, which people already trust, could be taken to receive in its place.
    const ending = row.slug.match(/-[0-9a-f]{8}$/)?.[0];
    if (ending && words.endsWith(ending)) words = words.slice(0, -ending.length);
    nextSlug = `${words}-${crypto.randomUUID().slice(0, 8)}`;
  }
  if (RESERVED_SLUGS.includes(nextSlug)) {
    throw new HttpError(409, "Esse endereço é do próprio site. Escolha outro.");
  }
  await requireSafeContent(env, "slug", {
    text: words.replaceAll("-", " "),
    caixinha,
  });

  const existingCard = await env.DB.prepare("SELECT id FROM cards WHERE slug = ? AND id != ?")
    .bind(nextSlug, row.id)
    .first<{ id: string }>();
  const existingAlias = await env.DB.prepare(
    "SELECT card_id FROM card_slug_aliases WHERE slug = ? AND card_id != ?",
  )
    .bind(nextSlug, row.id)
    .first<{ card_id: string }>();
  if (existingCard || existingAlias) {
    throw new HttpError(409, "Essa URL já está sendo usada por outro cartão.");
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM card_slug_aliases WHERE slug = ? AND card_id = ?").bind(
      nextSlug,
      row.id,
    ),
    env.DB.prepare(
      `INSERT OR IGNORE INTO card_slug_aliases (slug, card_id, created_at)
       SELECT slug, id, ? FROM cards WHERE id = ? AND slug != ?`,
    ).bind(now, row.id, nextSlug),
    env.DB.prepare("UPDATE cards SET slug = ?, updated_at = ? WHERE id = ?").bind(
      nextSlug,
      now,
      row.id,
    ),
  ]);

  const updated = await publishFresh(env, row.id, input.origin);
  await purgeCardCache(input.origin, row.slug);
  return toPublicCard(updated, input.origin);
}

export async function updateCardPassword(
  env: Env,
  input: {
    id: string;
    password: string;
    editToken?: string;
    ownerOverride?: boolean;
  },
): Promise<void> {
  const row = await getCardRowById(env, input.id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!input.ownerOverride && !(await canEditCard(env, row, input.editToken ?? null))) {
    throw new HttpError(401, INVALID_KEY);
  }
  if (input.password.length < 8 || input.password.length > 128) {
    throw new HttpError(400, "A senha deve ter entre 8 e 128 caracteres.");
  }
  const passwordRecord = await hashPassword(input.password);
  await env.DB.prepare("UPDATE cards SET password_hash = ?, password_salt = ? WHERE id = ?")
    .bind(passwordRecord.hash, passwordRecord.salt, row.id)
    .run();
}

export async function deleteCard(
  env: Env,
  input: { id: string; origin: string; editToken?: string; ownerOverride?: boolean },
): Promise<void> {
  const row = await getCardRowById(env, input.id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!input.ownerOverride && !(await canEditCard(env, row, input.editToken ?? null))) {
    throw new HttpError(401, INVALID_KEY);
  }
  await removeCard(env, row.id, row.photo_key);
  await purgeCardCache(input.origin, row.slug);
}

export async function getPublicCardById(env: Env, id: string, origin: string): Promise<PublicCard> {
  const row = await getCardRowById(env, id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  return toPublicCard(row, origin);
}

/** True for the key given at creation, which never expires. False for a 30-day one. */
export async function isPermanentKey(env: Env, id: string, editToken: string): Promise<boolean> {
  const row = await getCardRowById(env, id);
  return row !== null && (await tokenMatches(editToken, row.edit_token_hash));
}

export async function unlockCard(
  env: Env,
  slug: string,
  password: string,
  origin: string,
): Promise<PublicCard & { editToken: string }> {
  const row = await getCardRowBySlug(env, slug);
  if (!row || !(await passwordMatches(password, row.password_hash, row.password_salt))) {
    throw new HttpError(401, "URL ou senha incorretos.");
  }
  const editToken = randomToken();
  const tokenHash = await sha256(editToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM editor_sessions WHERE expires_at <= ?").bind(now.toISOString()),
    env.DB.prepare(
      "INSERT INTO editor_sessions (token_hash, card_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
    ).bind(tokenHash, row.id, expiresAt, now.toISOString()),
  ]);
  return { ...toPublicCard(row, origin), editToken };
}

export async function getCardHtmlBySlug(
  env: Env,
  slug: string,
): Promise<{ row: StoredCard; object: R2ObjectBody } | null> {
  const row = await getCardRowBySlug(env, slug);
  if (!row) return null;
  const object = await env.CARDS.get(`cards/${row.id}/index.html`);
  if (!object) return null;
  return { row: toStoredCard(row), object };
}

export async function getMedia(
  env: Env,
  id: string,
  kind: "photo" | "social" | `hybrid:${string}`,
): Promise<{ row: CardRow; object: R2ObjectBody } | null> {
  const row = await getCardRowById(env, id);
  if (!row) return null;
  const key = kind === "social" ? row.social_key : kind === "photo" ? row.photo_key : `cards/${id}/${kind.slice(7)}`;
  const object = key ? await env.CARDS.get(key) : null;
  return object && { row, object };
}

export async function listCards(env: Env, origin: string): Promise<PublicCard[]> {
  const rows = await selectCards(env, "ORDER BY updated_at DESC LIMIT 50");
  return rows.map((row) => toPublicCard(row, origin));
}

export async function refreshCardHtml(env: Env, origin: string): Promise<{ refreshed: number }> {
  const rows = await selectCards(env, "ORDER BY updated_at DESC LIMIT 500");
  let refreshed = 0;
  for (const row of rows) {
    if (await publishCard(env, row, origin)) refreshed++;
  }
  return { refreshed };
}

export function resolveOrigin(request: Request, env: Env): string {
  return env.PUBLIC_ORIGIN.trim().replace(/\/$/, "") || new URL(request.url).origin;
}

function toStoredCard(row: CardRow): StoredCard {
  const manifest = CardManifestSchema.parse(JSON.parse(row.manifest_json));
  if (!row.paid) delete manifest.finishes; // refunded: back to the free version
  return {
    id: row.id,
    slug: row.slug,
    manifest,
    photoKey: row.photo_key,
    socialKey: row.social_key,
    revisionCount: row.revision_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toPublicCard(row: CardRow, origin: string): PublicCard {
  const stored = toStoredCard(row);
  const photoUrl = `${origin}/media/${row.id}/photo`;
  return {
    ...stored,
    url: `${origin}/${row.slug}`,
    photoUrl,
    socialImageUrl: row.social_key
      ? `${origin}/media/${row.id}/social?v=${encodeURIComponent(row.updated_at)}`
      : photoUrl,
    paid: Boolean(row.paid),
  };
}

/**
 * Writes the public page from the row, then reads the row again: the page must
 * match the database even when another request saved or deleted the card meanwhile.
 * Returns the row it published, or null when the card is gone.
 */
async function publishCard(env: Env, row: CardRow, origin: string): Promise<CardRow | null> {
  let current = row;
  // ponytail: five rounds cover any real overlap; a per-card Durable Object if edits ever get that busy.
  for (let round = 0; round < 5; round++) {
    await writeCardHtml(env, current, origin);
    await purgeCardCache(origin, current.slug);
    const latest = await getCardRowById(env, row.id);
    if (!latest) {
      await env.CARDS.delete(generatedKeys(row.id));
      return null;
    }
    if (pageSource(latest) === pageSource(current)) return latest;
    current = latest;
  }
  return current;
}

/** Everything the public page is built from. */
function pageSource({ manifest_json, slug, social_key, updated_at, paid }: CardRow): string {
  return JSON.stringify([manifest_json, slug, social_key, updated_at, paid]);
}

/** Publishes the card as it is in the database now, not as it was before a slow check. */
async function publishFresh(env: Env, id: string, origin: string): Promise<CardRow> {
  const row = await getCardRowById(env, id);
  const published = row && (await publishCard(env, row, origin));
  if (!published) throw new HttpError(404, "Cartão não encontrado.");
  return published;
}

/** After a payment or a refund. False when the card no longer exists. */
export async function republishCard(env: Env, id: string, origin: string): Promise<boolean> {
  const row = await getCardRowById(env, id);
  return row !== null && (await publishCard(env, row, origin)) !== null;
}

function generatedKeys(id: string): string[] {
  return [`cards/${id}/index.html`, `cards/${id}/social.jpg`, ...hybridKeys(id)];
}

/** Files first, so a failure can be retried; files again, for a write that was in flight. */
async function removeCard(env: Env, id: string, photoKey: string): Promise<void> {
  await env.CARDS.delete([photoKey, ...generatedKeys(id)]);
  await env.DB.prepare("DELETE FROM cards WHERE id = ?").bind(id).run();
  await env.CARDS.delete(generatedKeys(id));
  await env.DB.prepare("DELETE FROM hybrids WHERE card_id = ?")
    .bind(id)
    .run()
    .catch((error) => {
      if (!String(error).includes("no such table")) throw error; // before migration 0009
    });
}

async function writeCardHtml(env: Env, row: CardRow, origin: string): Promise<void> {
  const card = toPublicCard(row, origin);
  if (card.manifest.template === "hibrido") {
    // What is stored is what strangers get: locked until paid. The owner's page is drawn per request.
    await env.CARDS.put(`cards/${row.id}/index.html`, await hybridHtml(env, row, card, origin, false), {
      httpMetadata: { contentType: "text/html; charset=UTF-8", cacheControl: CARD_CACHE_CONTROL },
      customMetadata: { cardId: row.id, kind: "html", slug: row.slug },
    });
    return;
  }
  const page = card.manifest.pix
    ? "caixinha"
    : card.manifest.links
      ? "profissional"
      : card.manifest.accent === "natal" ? "natal" : "";
  const html = renderCardDocument(card.manifest, {
    photoUrl: card.photoUrl,
    socialImageUrl: card.socialImageUrl,
    canonicalUrl: card.url,
    productUrl: origin,
    paid: card.paid,
    actions: {
      createUrl: `${origin}/${page}?de=cartao`,
      reportUrl: `${origin}/denunciar/${row.id}`,
    },
  });
  await env.CARDS.put(`cards/${row.id}/index.html`, html, {
    httpMetadata: {
      contentType: "text/html; charset=UTF-8",
      cacheControl: CARD_CACHE_CONTROL,
    },
    customMetadata: { cardId: row.id, kind: "html", slug: row.slug },
  });
}

/** Every card read goes through here, so "paid" always comes from the orders. */
async function selectCards(env: Env, tail: string, ...values: unknown[]): Promise<CardRow[]> {
  const read = async (paid: string) =>
    (await env.DB.prepare(`SELECT cards.*, ${paid} AS paid FROM cards ${tail}`).bind(...values).all<CardRow>())
      .results;
  try {
    return await read("EXISTS (SELECT 1 FROM orders WHERE orders.card_id = cards.id AND orders.status = 'paid')");
  } catch (error) {
    // Code can reach production before migration 0007: cards must keep opening.
    if (!String(error).includes("no such table: orders")) throw error;
    return read("0");
  }
}

export async function getCardRowById(env: Env, id: string): Promise<CardRow | null> {
  return (await selectCards(env, "WHERE id = ?", id))[0] ?? null;
}

export async function getCardRowBySlug(env: Env, slug: string): Promise<CardRow | null> {
  const [row] = await selectCards(
    env,
    `LEFT JOIN card_slug_aliases ON card_slug_aliases.card_id = cards.id
     WHERE cards.slug = ? OR card_slug_aliases.slug = ?
     LIMIT 1`,
    slug,
    slug,
  );
  return row ?? null;
}

export async function requireEditableCard(env: Env, id: string, editToken: string): Promise<CardRow> {
  const row = await getCardRowById(env, id);
  if (!row) throw new HttpError(404, "Cartão não encontrado.");
  if (!(await canEditCard(env, row, editToken))) {
    throw new HttpError(401, INVALID_KEY);
  }
  return row;
}

async function canEditCard(env: Env, row: CardRow, editToken: string | null): Promise<boolean> {
  if (!editToken) return false;
  if (await tokenMatches(editToken, row.edit_token_hash)) return true;
  const tokenHash = await sha256(editToken);
  const session = await env.DB.prepare(
    "SELECT 1 AS allowed FROM editor_sessions WHERE token_hash = ? AND card_id = ? AND expires_at > ?",
  )
    .bind(tokenHash, row.id, new Date().toISOString())
    .first<{ allowed: number }>();
  return session?.allowed === 1;
}

async function purgeCardCache(origin: string, slug: string): Promise<void> {
  const cache = await caches.open(CARD_CACHE_NAME);
  await cache.delete(new Request(`${origin}/${slug}`));
}
