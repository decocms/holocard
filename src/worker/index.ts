import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { Hono } from "hono";
import { brText, PIX_KEY_LABELS, type PixKey, readPixKey } from "@/core/brcode";
import { caixinhaManifest, JOB_MAX } from "@/core/caixinha";
import {
  type CardLink,
  LINK_KINDS,
  LINK_LABELS,
  proManifest,
  readLink,
  readServices,
  ROLE_MAX,
  SERVICE_GROUPS_MAX,
} from "@/core/profissional";
import { type Animal, ANIMAIS, animalJson, findAnimal, themeAnimal } from "@/core/animais";
import { type CardTheme, CARD_THEMES, isCardTheme, themedManifest } from "@/core/themes";
import { azulejoColors } from "@/core/azulejo";
import { themeOrder } from "@/core/datas";
import { type CardManifest, CardManifestSchema, CLIENT_EVENTS, IMAGE_PACKS, PRICE_CENTS } from "@/core/types";
import { requireMcpAuth } from "./auth";
import {
  CARD_CACHE_CONTROL,
  CARD_CACHE_NAME,
  consumeEditLimit,
  consumeUnlockLimit,
  createCard,
  deleteCard,
  getCardHtmlBySlug,
  getMedia,
  getPublicCardById,
  HttpError,
  isPermanentKey,
  requireEditableCard,
  requireJpeg,
  resolveOrigin,
  reviseCard,
  setSocialImage,
  toPublicCard,
  unlockCard,
  updateCardManifest,
  updateCardPassword,
  updateCardSlug,
  withCreateLimit,
} from "./cards";
import { buyImages, checkPayments, eraseImage, eraseOldImages, ImageJob, readImage, readWallet, startImage } from "./images";
import {
  createHybrid,
  eraseUnpaidHybrids,
  HYBRID_FILES,
  type HybridFile,
  drawHybrid,
  hybridEnabled,
  hybridStatus,
  isOwner,
  mediaAccess,
  ownerCookie,
  ownerPage,
  retryHybrid,
} from "./hibrido";
import { legalPage } from "./legal";
import { clientAddress } from "./limits";
import { handleMcp } from "./mcp";
import { imagesEnabled, pixEnabled, receivePixWebhook, startPix } from "./pix";
import { recordReport, reportPage } from "./report";
import { requestCountry, requestDims, track, visitorHash } from "./track";

const app = new Hono<{ Bindings: Env }>();

app.use("/mcp", requireMcpAuth);
app.use("/mcp/*", requireMcpAuth);

app.get("/api/health", (context) =>
  context.json({
    ok: true,
    name: "holocard",
    createModel: context.env.CREATE_MODEL,
    revisionModel: context.env.REVISION_MODEL,
  }),
);

app.post("/api/cards", async (context) => {
  const form = await cardForm(context.req.raw);
  const photo = form.get("photo");
  const animalId = form.get("animal");
  const signature = form.get("signature");
  const password = form.get("password");
  const theme = form.get("theme") ?? undefined;
  if (theme !== undefined && theme !== "caixinha" && theme !== "profissional" && !isCardTheme(theme)) throw new HttpError(400, "Escolha um tema da lista.");
  // No photo: the animal asked for, or else the one of the theme, as the site does.
  const animal = photo instanceof File ? undefined : (findAnimal(animalId) ?? (isCardTheme(theme) ? themeAnimal(theme) : undefined));
  if (animalId !== null && !findAnimal(animalId)) throw new HttpError(400, "Escolha um bichinho da lista em /api/animais, ou envie uma foto.");
  if (!(photo instanceof File) && !animal) throw new HttpError(400, "Escolha uma foto.");
  if (signature !== null && (typeof signature !== "string" || signature.length > 60)) {
    throw new HttpError(400, "A assinatura deve ter no máximo 60 caracteres.");
  }
  if (
    password !== null &&
    (typeof password !== "string" || password.length < 8 || password.length > 128)
  ) {
    throw new HttpError(400, "A senha deve ter entre 8 e 128 caracteres.");
  }
  // A prompt with the natal theme is the previous /natal page, still open on someone's phone.
  const written = theme && (theme !== "natal" || form.has("message"));
  const words =
    theme === "caixinha" ? caixinhaCard(form) : theme === "profissional" ? proCard(form) : written ? writtenCard(form, theme) : modelRequest(form);
  if (photo instanceof File && photo.size > 8 * 1024 * 1024) throw new HttpError(413, "A foto deve ter no máximo 8 MB.");
  const bytes = photo instanceof File ? await photo.arrayBuffer() : await animalPhoto(context.env, context.req.url, animal);
  requireJpeg(bytes);
  const card = await withCreateLimit(context.env, context.req.raw, () =>
    createCard(context.env, {
      ...words,
      signature: signature?.trim(),
      password: password ?? undefined,
      consent: form.get("consent") === "yes",
      photo: bytes,
      origin: resolveOrigin(context.req.raw, context.env),
      from: eventSource(form.get("from")),
      christmas: theme === "natal",
      theme,
      picture: animal ? "animal" : ["own", "animal"].find((kind) => kind === form.get("picture")),
    }),
  );
  return noStoreJson({ card }, 201);
});

app.get("/api/animais", (context) => {
  const origin = resolveOrigin(context.req.raw, context.env);
  return Response.json(
    { animais: ANIMAIS.map((animal) => animalJson(animal, origin)), themes: Object.keys(CARD_THEMES) },
    { headers: { "cache-control": "public, max-age=300" } },
  );
});

app.post("/api/cards/open", async (context) => {
  const body: { url?: unknown; password?: unknown } = await context.req
    .json<{ url?: unknown; password?: unknown }>()
    .catch(() => ({}));
  if (typeof body.url !== "string" || typeof body.password !== "string") {
    throw new HttpError(400, "Informe a URL e a senha do cartão.");
  }
  if (body.password.length < 8 || body.password.length > 128) {
    throw new HttpError(401, "URL ou senha incorretos.");
  }
  const slug = cardSlugFromUrl(body.url);
  await consumeUnlockLimit(context.env, context.req.raw, slug);
  const card = await unlockCard(
    context.env,
    slug,
    body.password,
    resolveOrigin(context.req.raw, context.env),
  );
  return noStoreJson({ card });
});

app.get("/api/cards/:id", async (context) => {
  const card = await visibleCard(context.env, context.req.raw, context.req.param("id"));
  return noStoreJson({ card });
});

/** A cartão híbrido that nobody paid for is its owner's alone: everyone else gets a 404, not its words. */
async function visibleCard(env: Env, request: Request, id: string) {
  const card = await getPublicCardById(env, id, resolveOrigin(request, env));
  if (card.manifest.template === "hibrido" && !card.paid && !(await isOwner(env, request, id))) {
    throw new HttpError(404, "Cartão não encontrado.");
  }
  return card;
}

// Cartão híbrido. All of these answer 404 while HYBRID is not "on".
app.post("/api/hibrido", async (context) => {
  const form = await context.req.formData().catch(() => {
    throw new HttpError(400, "Envie a foto em JPG, a frase e a ocasião.");
  });
  const origin = resolveOrigin(context.req.raw, context.env);
  const card = await createHybrid(context.env, context.req.raw, form, origin);
  const response = noStoreJson({ card }, 201);
  response.headers.append("set-cookie", ownerCookie(card.id, card.editToken, new URL(context.req.url).protocol === "https:"));
  return response;
});

app.get("/api/hibrido/:id", async (context) => {
  if (!hybridEnabled(context.env)) throw new HttpError(404, "O cartão com IA não está disponível.");
  return noStoreJson(await hybridStatus(context.env, context.req.raw, context.req.param("id")));
});

app.post("/api/hibrido/:id/retry", async (context) => {
  if (!hybridEnabled(context.env)) throw new HttpError(404, "O cartão com IA não está disponível.");
  return noStoreJson(await retryHybrid(context.env, context.req.raw, context.req.param("id")));
});

/** Gives this browser its owner cookie again, from the key it kept. The key travels in a header, never in a URL. */
app.post("/api/cards/:id/owner", async (context) => {
  const id = context.req.param("id");
  const editToken = context.req.header("x-edit-token") ?? "";
  // The header's key itself, not the cookie: a stale cookie must not stamp a wrong key into a new one.
  await requireEditableCard(context.env, id, editToken);
  const response = noStoreJson({ ok: true });
  response.headers.append("set-cookie", ownerCookie(id, editToken, new URL(context.req.url).protocol === "https:"));
  return response;
});

/** Lets the site keep a key that never expires instead of the 30-day one of a password. */
app.get("/api/cards/:id/key", async (context) =>
  noStoreJson({
    permanent: await isPermanentKey(
      context.env,
      context.req.param("id"),
      context.req.header("x-edit-token") ?? "",
    ),
  }),
);

app.put("/api/cards/:id/social", async (context) => {
  const contentType = context.req.header("content-type")?.split(";")[0];
  if (contentType !== "image/jpeg") throw new HttpError(400, "A prévia deve ser JPEG.");
  const bytes = await context.req.arrayBuffer();
  if (bytes.byteLength > 2 * 1024 * 1024) {
    throw new HttpError(413, "A prévia deve ter no máximo 2 MB.");
  }
  requireJpeg(bytes);
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  await consumeEditLimit(context.env, context.req.raw);
  const card = await setSocialImage(
    context.env,
    context.req.param("id"),
    editToken,
    bytes,
    resolveOrigin(context.req.raw, context.env),
  );
  return noStoreJson({ card });
});

app.put("/api/cards/:id/password", async (context) => {
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  const body: { password?: unknown } = await context.req
    .json<{ password?: unknown }>()
    .catch(() => ({}));
  if (typeof body.password !== "string") {
    throw new HttpError(400, "Informe a nova senha.");
  }
  await updateCardPassword(context.env, {
    id: context.req.param("id"),
    password: body.password,
    editToken,
  });
  return noStoreJson({ updated: true });
});

app.put("/api/cards/:id/slug", async (context) => {
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  const body: { slug?: unknown } = await context.req
    .json<{ slug?: unknown }>()
    .catch(() => ({}));
  if (typeof body.slug !== "string" || !body.slug.trim() || body.slug.length > 100) {
    throw new HttpError(400, "Escolha uma URL com até 100 caracteres.");
  }
  await consumeEditLimit(context.env, context.req.raw);
  const card = await updateCardSlug(context.env, {
    id: context.req.param("id"),
    slug: body.slug,
    editToken,
    origin: resolveOrigin(context.req.raw, context.env),
  });
  return noStoreJson({ card });
});

app.put("/api/cards/:id", async (context) => {
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  const body: { manifest?: unknown } = await context.req
    .json<{ manifest?: unknown }>()
    .catch(() => ({}));
  await consumeEditLimit(context.env, context.req.raw);
  const card = await updateCardManifest(context.env, {
    id: context.req.param("id"),
    manifest: body.manifest,
    editToken,
    origin: resolveOrigin(context.req.raw, context.env),
  });
  return noStoreJson({ card });
});

app.post("/api/cards/:id/revisions", async (context) => {
  const body: { prompt?: unknown } = await context.req
    .json<{ prompt?: unknown }>()
    .catch(() => ({}));
  if (typeof body.prompt !== "string" || body.prompt.trim().length < 4 || body.prompt.length > 400) {
    throw new HttpError(400, "A revisão deve ter entre 4 e 400 caracteres.");
  }
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  await consumeEditLimit(context.env, context.req.raw);
  const card = await reviseCard(context.env, {
    id: context.req.param("id"),
    instruction: body.prompt.trim(),
    editToken,
    origin: resolveOrigin(context.req.raw, context.env),
  });
  return noStoreJson({ card });
});

app.delete("/api/cards/:id", async (context) => {
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  await deleteCard(context.env, {
    id: context.req.param("id"),
    editToken,
    origin: resolveOrigin(context.req.raw, context.env),
  });
  return noStoreJson({ deleted: true });
});

app.get("/api/pix", (context) =>
  noStoreJson({
    ...(pixEnabled(context.env) ? { enabled: true, priceCents: PRICE_CENTS } : { enabled: false }),
    ...(imagesEnabled(context.env) && {
      imagePacks: IMAGE_PACKS,
      imageSales: context.env.AI_IMAGES === ("on" as string),
    }),
  }),
);

// The wallet key travels in x-wallet-key. All of these answer 404 while the pictures are off.
app.get("/api/images", async (context) => noStoreJson(await readWallet(context.env, context.req.raw)));

app.post("/api/images", async (context) => {
  const body = await context.req.json<{ id?: unknown; prompt?: unknown } | null>().catch(() => null);
  return noStoreJson(await startImage(context.env, context.req.raw, body ?? {}));
});

app.post("/api/images/pix", async (context) => {
  const body = await context.req.json<{ images?: unknown } | null>().catch(() => null);
  return noStoreJson(await buyImages(context.env, context.req.raw, body?.images));
});

app.post("/api/images/check", async (context) =>
  noStoreJson(await checkPayments(context.env, context.req.raw)),
);

app.delete("/api/images/:id", async (context) =>
  noStoreJson(await eraseImage(context.env, context.req.raw, context.req.param("id"))),
);

app.get("/api/images/:id", async (context) => {
  const file = await readImage(context.env, context.req.raw, context.req.param("id"));
  return new Response(file.body, {
    headers: {
      "content-type": file.httpMetadata?.contentType ?? "image/jpeg",
      "cache-control": "private, max-age=86400",
      vary: "x-wallet-key",
      "x-content-type-options": "nosniff",
    },
  });
});

app.post("/api/cards/:id/pix", async (context) => {
  const editToken = context.req.header("x-edit-token");
  if (!editToken) throw new HttpError(401, "Chave de edição ausente.");
  return noStoreJson(
    await startPix(context.env, context.req.raw, { id: context.req.param("id"), editToken }),
  );
});

app.post("/api/pix/webhook", (context) =>
  receivePixWebhook(context.env, context.req.raw, resolveOrigin(context.req.raw, context.env)),
);

// Only with Pix on: until then the site stays as it was, drafts included.
for (const path of ["/termos", "/privacidade", "/reembolso"] as const) {
  app.get(path, (context, next) =>
    pixEnabled(context.env) ? plainHtml(legalPage(path, context.env)) : next(),
  );
}

app.all("/mcp", (context) => handleMcp(context.req.raw, context.env));
app.all("/mcp/*", (context) => handleMcp(context.req.raw, context.env));

app.get("/media/:id/:kind", async (context) => {
  const kind = context.req.param("kind");
  const hybrid = HYBRID_FILES[kind as HybridFile];
  if (kind !== "photo" && kind !== "social" && !hybrid) return context.notFound();
  const found = await getMedia(context.env, context.req.param("id"), hybrid ? `hybrid:${hybrid}` : (kind as "photo" | "social"));
  // Before payment, the files of a cartão híbrido only go to the device that made it.
  const cacheControl = found && (await mediaAccess(context.env, context.req.raw, found.row));
  if (!found || !cacheControl) return context.notFound();
  const { object } = found;
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", cacheControl);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-robots-tag", "noindex");
  return new Response(object.body, { headers });
});


// First-party analytics beacon for client-side events (see CLAUDE.md).
// Public by design: only listed names, always worth 1, writes fire-and-forget.
app.post("/e", async (context) => {
  const { success } = await context.env.EVENTS_LIMITER.limit({ key: clientAddress(context.req.raw) });
  if (!success) return noStoreJson({ ok: false }, 429);
  const body = await context.req.json<Record<string, unknown> | null>().catch(() => null);
  const name = CLIENT_EVENTS.find((event) => event === body?.name);
  if (!body || !name) return noStoreJson({ ok: false, error: "unknown event" }, 400);
  const request = context.req.raw;
  context.executionCtx.waitUntil(
    (async () => {
      await track(context.env, name, {
        path: typeof body.path === "string" ? body.path.slice(0, 256) : undefined,
        dims: {
          from: eventSource(body.from) ?? "unknown",
          ...(name === "link_click" && { kind: [...LINK_KINDS, "pix"].find((kind) => kind === body.kind) ?? "unknown" }),
          ...((name === "preview_open" || name === "agent_prompt_copy") && {
            kind: ["normal", "natal", "caixinha", "profissional"].find((kind) => kind === body.kind) ?? "unknown",
          }),
          ...(name === "preview_open" && {
            content: ["example", "own"].find((content) => content === body.content) ?? "unknown",
          }),
          ...(name === "motion_permission" && { result: ["granted", "denied", "error"].find((result) => result === body.result) ?? "unknown" }),
          ...requestDims(request),
        },
        visitor: await visitorHash(context.env, request),
        country: requestCountry(request),
      });
    })(),
  );
  return noStoreJson({ ok: true });
});

/** The gallery for people: the same list as /api/animais, with the pictures. */
app.get("/animais", () => {
  const items = ANIMAIS.map(
    ({ id, name, theme, file }) =>
      `<li><img src="/exemplos/${file}.webp" alt="" width="240" height="240" loading="lazy"><b>${name}</b><code>${id}</code><small>${theme}</small></li>`,
  ).join("");
  return new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bichinhos do holocard</title><meta name="theme-color" content="#f6efe2"><style>html{background:#f6efe2;color-scheme:light}body{margin:0;padding:20px;font:16px/1.4 system-ui,sans-serif;background:#f6efe2;color:#2a1e12}h1{margin:0 0 4px}ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;padding:0;list-style:none}li{display:grid;gap:4px;padding:10px;border-radius:16px;background:#fff}img{width:100%;height:auto;border-radius:10px}code{font-size:.85rem}small{color:#7a6a58}</style><h1>Bichinhos do holocard</h1><p>Escolha um para o seu cartão. Agentes: use o <code>id</code> no campo <code>animal</code> de <code>POST /api/cards</code> (veja <a href="/llms.txt">/llms.txt</a>).</p><ul>${items}</ul></html>`,
    {
      headers: {
        "content-type": "text/html; charset=UTF-8",
        "cache-control": "public, max-age=300",
        "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "x-content-type-options": "nosniff",
      },
    },
  );
});

app.get("/denunciar/:id", async (context) => {
  return plainHtml(reportPage(await visibleCard(context.env, context.req.raw, context.req.param("id"))));
});

app.post("/denunciar/:id", async (context) => {
  const card = await visibleCard(context.env, context.req.raw, context.req.param("id"));
  const { reason } = await context.req.parseBody();
  try {
    await recordReport(context.env, context.req.raw, card, reason);
  } catch (error) {
    if (!(error instanceof HttpError)) throw error;
    return plainHtml(reportPage(card, { error: error.message }), error.status);
  }
  return plainHtml(reportPage(card, { sent: true }));
});

/** One pageview row with the full request/response dimensions attached. */
async function trackPageview(
  env: Env,
  request: Request,
  path: string,
  response?: Response,
): Promise<void> {
  await track(env, "pageview", {
    path,
    visitor: await visitorHash(env, request),
    country: requestCountry(request),
    dims: requestDims(request, response),
  });
}

app.get("/hibrido", async (context, next) => {
  if (!hybridEnabled(context.env)) return next();
  const request = context.req.raw;
  const response = await context.env.ASSETS.fetch(request);
  context.executionCtx.waitUntil(trackPageview(context.env, request, "/hibrido", response));
  return response;
});

/**
 * The home opens in the colors and the animal of the date coming up, before the app runs:
 * index.html has those of Natal, which /natal keeps. The app orders the themes the same way.
 */
function homeFirstPaint(response: Response): Response {
  if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html")) return response;
  const theme = themeOrder()[0]!;
  const colors = azulejoColors({ accent: CARD_THEMES[theme].accent, customColor: "" });
  const vars = Object.entries(colors).map(([name, value]) => `--${name}:${value};`).join("");
  const painted = new HTMLRewriter()
    .on('meta[name="theme-color"]', { element: (meta) => void meta.setAttribute("content", colors.deep) })
    .on('link[rel="preload"][as="image"]', {
      element: (link) => void link.setAttribute("href", `/exemplos/${themeAnimal(theme).file}.webp`),
    })
    .on("head", { element: (head) => void head.append(`<style>:root{--page:${colors.deep};${vars}}</style>`, { html: true }) })
    .transform(response);
  // The body changes with the date but the file's ETag does not: a 304 would keep yesterday's colors.
  const fresh = new Response(painted.body, painted);
  fresh.headers.delete("etag");
  return fresh;
}

for (const path of ["/", "/natal", "/caixinha", "/profissional"]) {
  app.get(path, async (context) => {
    const request = context.req.raw;
    // The home is painted per day: never answered with a 304 for an older paint.
    const asset = await context.env.ASSETS.fetch(path === "/" ? new Request(request.url) : request);
    const response = path === "/" ? homeFirstPaint(asset) : asset;
    context.executionCtx.waitUntil(trackPageview(context.env, request, path, response));
    return response;
  });
}

app.get("/:slug", async (context) => {
  const slug = context.req.param("slug");
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return context.notFound();
  const request = context.req.raw;
  const origin = resolveOrigin(request, context.env);
  // The owner of an unpaid cartão híbrido sees the whole card; the cache only has the locked one.
  const mine = await ownerPage(context.env, request, slug, origin, (row) => toPublicCard(row, origin));
  if (mine) {
    // The same walls as the public page: it is the same document, with the photo in it.
    mine.headers.set("content-security-policy", cardContentSecurityPolicy());
    mine.headers.set("x-frame-options", "SAMEORIGIN");
    context.executionCtx.waitUntil(trackPageview(context.env, request, `/${slug}`, mine));
    return mine;
  }
  const cache = await caches.open(CARD_CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    context.executionCtx.waitUntil(trackPageview(context.env, request, `/${slug}`, cached));
    return cached;
  }

  const result = await getCardHtmlBySlug(context.env, slug);
  // A card that does not exist is a 404, not a pageview: slug-shaped probes
  // (/admin, /config, /.env-ish guesses) were being counted as traffic and
  // answered with whatever the asset server had. They land in "blocked"
  // instead, so scanning stays visible without inflating visitors.
  if (!result) {
    context.executionCtx.waitUntil(
      track(context.env, "blocked", {
        path: `/${slug}`,
        visitor: await visitorHash(context.env, request),
        country: requestCountry(request),
        dims: requestDims(request),
      }),
    );
    return context.text("Not found\n", 404, {
      "cache-control": "public, max-age=300",
      "x-robots-tag": "noindex",
    });
  }
  if (result.row.slug !== slug) {
    return Response.redirect(`${resolveOrigin(request, context.env)}/${result.row.slug}`, 301);
  }
  const headers = new Headers();
  result.object.writeHttpMetadata(headers);
  headers.set("etag", result.object.httpEtag);
  headers.set("cache-control", CARD_CACHE_CONTROL);
  headers.set("x-robots-tag", "noindex");
  headers.set("content-security-policy", cardContentSecurityPolicy());
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "SAMEORIGIN");
  const response = new Response(result.object.body, { headers });
  context.executionCtx.waitUntil(cache.put(request, response.clone()));
  context.executionCtx.waitUntil(trackPageview(context.env, request, `/${slug}`, response));
  return response;
});


app.all("*", (context) => context.env.ASSETS.fetch(context.req.raw));

app.onError((error, context) => {
  if (error instanceof HttpError) return noStoreJson({ error: error.message, error_en: ERRORS_EN[error.status] }, error.status);
  console.error(
    JSON.stringify({
      event: "unhandled_error",
      path: context.req.path,
      error: error instanceof Error ? error.stack ?? error.message : String(error),
    }),
  );
  return noStoreJson({ error: "Não foi possível concluir agora. Tente novamente." }, 500);
});

export class HybridJob extends WorkflowEntrypoint<Env, { id: string }> {
  async run(event: WorkflowEvent<{ id: string }>, step: WorkflowStep) {
    // No retries: a second run would pay for the pictures again. A job that dies is given up after STALE_MS.
    await step.do("draw", { retries: { limit: 0, delay: 0 }, timeout: "9 minutes" }, () =>
      drawHybrid(this.env, event.payload.id),
    );
  }
}

export { ImageJob };

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const cutoff = Date.now() - 90 * 24 * 60 * 60 * 1000;
    await env.DB.prepare("DELETE FROM events WHERE ts < ?").bind(cutoff).run();
    await eraseOldImages(env);
    await eraseUnpaidHybrids(env, env.PUBLIC_ORIGIN);
  },
};

/** For agents: `error` says it in pt-BR for the person, this says what to do about it. */
const ERRORS_EN: Record<HttpError["status"], string> = {
  400: "A field is missing, invalid or too long (the Portuguese message says which). Fix it and send again.",
  401: "Wrong or missing edit token or password.",
  402: "Payment required.",
  404: "Not found.",
  409: "Conflict with the current state (address taken, limit used up, or something already in progress). The Portuguese message says which.",
  413: "Too large: a photo is up to 8 MB.",
  422: "Refused by the safety check. Tell your human; do not try to get around it.",
  429: "Daily limit for this network address reached. Try tomorrow.",
  500: "Our side failed. Nothing was published. Wait a minute and try once more.",
  503: "Temporarily unavailable or daily capacity reached. Try later; the Portuguese message says what happened.",
};

function noStoreJson(
  body: unknown,
  status: 200 | 201 | HttpError["status"] = 200,
): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/**
 * The site sends multipart; agents may send JSON with the same field names. JSON is read
 * into a form so both go down one path, limits and checks included. `true` reads as "yes"
 * (consent); other non-strings are dropped, and a photo only travels in multipart.
 */
async function cardForm(request: Request): Promise<FormData> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return request.formData().catch(() => {
      throw new HttpError(400, "Envie o cartão como JSON ou multipart/form-data (com a foto em JPG).");
    });
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "O corpo deve ser um objeto JSON.");
  const form = new FormData();
  for (const [name, value] of Object.entries(body)) {
    if (name === "photo") continue;
    if (typeof value === "string") form.set(name, value);
    else if (value === true) form.set(name, "yes");
  }
  // Only agents send JSON: counted as "api" unless they say otherwise.
  if (!form.has("from")) form.set("from", "api");
  return form;
}

/** The JPEG of an animal, from the site's own files: nothing is uploaded or generated. */
async function animalPhoto(env: Env, url: string, animal: Animal | undefined): Promise<ArrayBuffer> {
  const response = animal && (await env.ASSETS.fetch(new Request(new URL(`/exemplos/${animal.file}.jpg`, url))));
  if (!response?.ok) throw new HttpError(500, "Não foi possível abrir a imagem do bichinho. Tente de novo.");
  return response.arrayBuffer();
}

/** Forms travel with CRLF line breaks, which would not match what the person typed. */
function formText(form: FormData, name: string): string {
  return String(form.get(name) ?? "").replaceAll("\r\n", "\n");
}

/** Who asks, their job, the message and the Pix. Each mistake gets its own answer. */
function caixinhaCard(form: FormData): { prompt: string; manifest: CardManifest } {
  const text = (name: string) => formText(form, name).trim();
  const [name, job, message] = [text("name"), text("job"), text("message")];
  if (!name || name.length > 60) throw new HttpError(400, "Escreva o nome da pessoa ou da equipe, com até 60 letras.");
  if (!job || job.length > JOB_MAX) throw new HttpError(400, `Escreva o trabalho com até ${JOB_MAX} letras.`);
  if (!message || message.length > 320) throw new HttpError(400, "Escreva um recado de até 320 letras.");
  const chosen = chosenPixKey(text("pixKey"), text("pixKind"));
  const pixName = text("pixName");
  if (pixName.length > 60 || !brText(pixName, 25)) {
    throw new HttpError(400, "Escreva o nome de quem recebe como está no banco, com até 60 letras.");
  }
  const manifest = CardManifestSchema.parse(
    caixinhaManifest({ name, job, message, pix: { key: chosen.key, name: pixName } }),
  );
  return { prompt: message, manifest };
}

/** The key as banks register it. When it reads two ways, the kind the person chose settles it. */
function chosenPixKey(typed: string, kind: string): PixKey {
  const readings = readPixKey(typed);
  if (readings.length === 0) {
    throw new HttpError(400, "Essa chave Pix não é válida. Confira os números e as letras.");
  }
  const [chosen, other] = kind ? readings.filter((reading) => reading.kind === kind) : readings;
  if (!chosen || other) {
    const options = readings.map((reading) => PIX_KEY_LABELS[reading.kind]).join(" ou ");
    throw new HttpError(400, `Diga qual é o tipo da sua chave Pix: ${options}.`);
  }
  // An example filled in by an agent would publish a Pix that never pays (RFC 2606/6761 names, the zero key).
  if (/@(.+\.)?example(\.(com|net|org))?$|\.(test|invalid|localhost|example)$/.test(chosen.key) || /^[0-]+$/.test(chosen.key)) {
    throw new HttpError(400, "Essa chave Pix é um exemplo. Use a sua chave de verdade.");
  }
  return chosen;
}

/** Name, job, a few words, the links, and maybe a Pix and a list of services. Each mistake gets its own answer. */
function proCard(form: FormData): { prompt: string; manifest: CardManifest } {
  const text = (name: string) => formText(form, name).trim();
  const [name, role, about] = [text("name"), text("role"), text("about")];
  if (!name || name.length > 60) throw new HttpError(400, "Escreva o seu nome ou o do seu negócio, com até 60 letras.");
  if (!role || role.length > ROLE_MAX) throw new HttpError(400, `Escreva o que você faz com até ${ROLE_MAX} letras.`);
  if (!about || about.length > 320) throw new HttpError(400, "Escreva sobre o seu trabalho em até 320 letras.");
  const links: CardLink[] = [];
  for (const kind of LINK_KINDS) {
    const typed = text(kind);
    if (!typed) continue;
    const value = readLink(kind, typed);
    if (!value) throw new HttpError(400, `Confira o campo ${LINK_LABELS[kind]}.`);
    links.push({ kind, value });
  }
  if (!links.length) throw new HttpError(400, "Preencha pelo menos um contato, como o WhatsApp.");
  // The professional's own Pix: shown on the card, never a caixinha. The name defaults to the card's.
  let proPix: CardManifest["proPix"];
  if (text("pixKey")) {
    const pixName = text("pixName") || name;
    if (pixName.length > 60 || !brText(pixName, 25)) {
      throw new HttpError(400, "Escreva o nome de quem recebe o Pix como está no banco, com até 60 letras.");
    }
    proPix = { key: chosenPixKey(text("pixKey"), text("pixKind")).key, name: pixName };
  }
  const services = readServices(
    Array.from({ length: SERVICE_GROUPS_MAX }, (_, index) => ({
      title: text(`serviceTitle${index}`),
      text: text(`serviceItems${index}`),
    })),
  );
  if (typeof services === "string") throw new HttpError(400, services);
  return {
    prompt: about,
    manifest: CardManifestSchema.parse(proManifest({ name, role, about, links, proPix, services })),
  };
}

/** The site sends a theme and a message: published word for word. */
function writtenCard(form: FormData, theme: CardTheme): { prompt: string; manifest: CardManifest } {
  const text = (name: string) => formText(form, name);
  const { success, data } = CardManifestSchema.safeParse(
    themedManifest(theme, { message: text("message"), title: text("title"), signature: text("signature") }),
  );
  if (!success) {
    throw new HttpError(400, "Escreva uma frase de até 320 caracteres e um título de até 60.");
  }
  return { prompt: data.message, manifest: data };
}

/** A free request, written up by the model. Older pages and scripts send this. */
function modelRequest(form: FormData): { prompt: string } {
  const prompt = form.get("prompt");
  if (typeof prompt !== "string" || prompt.trim().length < 8 || prompt.length > 800) {
    throw new HttpError(400, "A mensagem deve ter entre 8 e 800 caracteres.");
  }
  return { prompt: prompt.trim() };
}

/** Where in the product an event started. Anything else is dropped. */
function eventSource(value: unknown): string | undefined {
  // "agente": a link an agent filled in. "api": an agent that published by itself (llms.txt).
  return ["home", "natal", "caixinha", "profissional", "hibrido", "hibrido-cartao", "cartao", "editor", "agente", "api"].find((source) => source === value);
}

function plainHtml(html: string, status = 200): Response {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=UTF-8",
      "cache-control": "no-store",
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; font-src 'self'; script-src ${CF_INSIGHTS_SCRIPT}; connect-src ${CF_INSIGHTS_CONNECT}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex",
    },
  });
}

// The zone injects the Cloudflare Web Analytics beacon into every HTML response;
// it loads from static.cloudflareinsights.com and posts to cloudflareinsights.com/cdn-cgi/rum.
const CF_INSIGHTS_SCRIPT = "https://static.cloudflareinsights.com";
const CF_INSIGHTS_CONNECT = "https://cloudflareinsights.com";

function cardContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    "img-src 'self' data:",
    "manifest-src 'self'",
    "style-src 'unsafe-inline'",
    "font-src 'self'",
    `script-src 'unsafe-inline' ${CF_INSIGHTS_SCRIPT}`,
    `connect-src 'self' ${CF_INSIGHTS_CONNECT}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
  ].join("; ");
}

function cardSlugFromUrl(value: string): string {
  let pathname = value.trim();
  try {
    pathname = new URL(pathname).pathname;
  } catch {
    pathname = pathname.split(/[?#]/, 1)[0] ?? "";
  }
  const slug = pathname.replace(/^\/+|\/+$/g, "").split("/").at(-1) ?? "";
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) {
    throw new HttpError(401, "URL ou senha incorretos.");
  }
  return slug;
}
