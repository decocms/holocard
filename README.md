# Holocard ✦

Turn one photo and one rough message into a personal, interactive holographic card.

Holocard has two deliberately separate layers:

- **Open core:** a deterministic card schema, four templates, a standalone HTML renderer, a CLI, examples, and an agent skill.
- **Managed app:** a Portuguese-first creator with a live preview, two optional Workers AI revisions, R2 hosting, D1 metadata, share previews, deletion controls, and a bearer-protected MCP endpoint.

The model never writes HTML. It returns a small validated manifest; the fixed renderer escapes every text field and produces the page.

## What Phase 1 includes

- One-screen creator: photo (optional), message, and theme, with a live preview of the real card. Without a photo, the card carries the porcelain animal of its theme, or of the job on `/caixinha`. Published word for word, limited per IP/day.
- Six themes, defined once in `src/core/themes.ts` for the site and the Worker.
- Optional signature and title, and an optional recovery password after the card exists.
- Browser-side photo optimization before upload.
- `azulejo`, `aurora`, `confetti`, and `keepsake` templates.
- A URL derived from the card title plus random characters, so it cannot be guessed.
- A Christmas page at `/natal`, with its own link preview.
- A free year-end tip page at `/caixinha`: the card carries the person's own Pix (see [Caixinha](#caixinha)).
- WhatsApp sharing from the editor and from the card, and a report link on every hosted card.
- Standalone HTML stored in R2 and cached at the edge.
- Fullscreen front/back card with a Holocard logo reverse.
- Accelerometer tilt on supported phones, with mouse hover and touch drag fallbacks.
- Direct text editing plus photo-height, preset/custom color, frame, and background-pattern controls, saved without consuming a revision.
- Editable public slug with collision checks and redirects from every previous URL.
- Open Graph/Twitter metadata and an optional 1200×630 JPEG preview generated in the browser.
- Up to two model-assisted revisions.
- Creator-held edit token for revision and permanent deletion.
- MCP tools for create, revise, get, list, and delete.
- WCAG AA-oriented controls and a complete reduced-motion mode.

Pix for per-card extras is built in and off by default (see [Pix](#pix)). The WhatsApp flow comes later.

## Architecture

```text
Browser / deco studio
        │
        ▼
Cloudflare Worker (Hono)
  ├─ static landing + creator assets
  ├─ /api/cards
  ├─ /mcp  (Bearer token)
  ├─ /media/:id/:kind
  └─ /:slug  → edge cache
        │
        ├─ Workers AI: manifest creation/revision
        ├─ D1: cards, revision history, rate counters
        └─ R2: photo, social JPEG, standalone HTML
```

Cards made on the site use the person's own words, with no text model. Revisions, and creation from a free `prompt` (MCP `create_card`, or `POST /api/cards` without a theme), use `@cf/openai/gpt-oss-120b` with Workers AI JSON Mode and are validated again with Zod. That creation has a deterministic fallback if AI is slow, unavailable, or past its daily budget; a failed revision keeps the card and is not counted.

Everything that becomes public (photo, text, custom address, social preview) first passes `MODERATION_MODEL`. Only an explicit approval publishes; an error asks the person to try again.

Daily limits live in `wrangler.jsonc`: `DAILY_CREATE_LIMIT` per visitor, `DAILY_AI_LIMIT` and `DAILY_MODERATION_LIMIT` for the whole site. A card with its social preview uses two moderation checks. Edits and previews stop at 80% of the moderation budget, so the rest is kept for new cards. A creation that fails on our side is not charged to the visitor, up to twice the limit in attempts. Setting a site-wide limit to `"0"` turns that model off.

## For agents

[`public/llms.txt`](public/llms.txt) tells an agent how to make a card for its human. The button “Fazer com Claude ou Codex” copies a prompt that points to it. The default path is a link with the words in the URL fragment (`/#tema=natal&titulo=…&frase=…&assina=…`, read by `src/core/prefill.ts`), which is not sent to the server; the person still adds a photo if they want one, confirms and publishes. `tests/llms.test.ts` compares the file with the themes and limits in the code and runs its examples.

Agents can also publish in one call: `POST /api/cards` takes JSON with the same fields as the site, and `animal` picks a porcelain animal from the gallery (`src/core/animais.ts`, served at `/animais` and `GET /api/animais`) instead of a photo. The server reads the animal's JPEG from `public/exemplos` and the card goes through the same daily limit and moderation as any other; JSON cards are counted as `from: "api"`, `picture: "animal"`. [`public/skill.md`](public/skill.md) is the same path as a SKILL.md, served at `/skill.md`. `tests/agentes.test.ts` runs its examples.

## Run locally

Requirements: Bun and a Cloudflare account.

```bash
bun install
cp .dev.vars.example .dev.vars
bun run types
bun run db:local
```

Run the Worker and Vite in separate terminals:

```bash
bun run dev:worker
bun run dev
```

Open `http://localhost:4001`. Vite proxies API, MCP, and media routes to Wrangler on port 8789.

Workers AI is a remote binding even during local development and may consume your Cloudflare allowance.

## Use the open renderer

The local CLI does not upload the photo or call any model:

```bash
bun run card:generate -- \
  --manifest examples/birthday.json \
  --image ./my-photo.jpg \
  --output ./holocard.html
```

The result is one self-contained HTML file with the photo embedded as a data URL.

The repository skill lives at `.agents/skills/create-holocard/SKILL.md`. Copy that directory into another compatible agent project together with this renderer, or use it directly from this repository.

## Deploy to Cloudflare

Authenticate once:

```bash
wrangler login
wrangler whoami
```

The `wrangler.jsonc` configuration uses automatic resource provisioning for:

- D1 database: `holocard`
- R2 bucket: `holocard-cards`
- Workers AI binding: `AI`
- Worker static assets

Create production secrets interactively:

```bash
wrangler secret put MCP_AUTH_TOKEN
wrangler secret put RATE_LIMIT_SALT
```

### Automatic deploys (Workers Builds)

Connect the GitHub repo once in the Cloudflare dashboard so every push to `main` builds and deploys:

1. In the Cloudflare dashboard, open the `holocard` Worker → **Settings** → **Builds**.
2. Under **Git Repository**, select **Connect** and authorize `decocms/holocard`.
3. Use these build settings:
   - Production branch: `main`
   - Build command: `bun run build`
   - Deploy command: `bunx wrangler deploy`
   - Root directory: `/`

After that, pushes to `main` deploy automatically. Non-`main` branches can use the default preview command (`bunx wrangler versions upload`).

### Manual deploy

```bash
bun run deploy
bun run db:remote
```

Production uses `https://holocard.page` as `PUBLIC_ORIGIN`. Change that value in `wrangler.jsonc` if the canonical domain moves.

Validate without publishing:

```bash
bun run deploy:dry
```

## Connect deco studio

Add an external MCP connection:

- URL: `https://<your-worker-or-domain>/mcp`
- Header: `Authorization: Bearer <MCP_AUTH_TOKEN>`

Available tools:

- `create_card` — accepts a public HTTPS URL of a JPG image, prompt, recovery password, and the person's 18+ confirmation (`consent: true`).
- `revise_card` — applies one of two available revisions.
- `update_card` — saves direct text and design changes without consuming a revision.
- `get_card`
- `list_cards`
- `set_social_image` — replaces a card's social preview as the MCP owner.
- `set_card_password` — sets or replaces a card's recovery password as the MCP owner.
- `update_card_slug` — changes the public URL while retaining the previous URL as a redirect.
- `refresh_card_html` — rebuilds stored cards after a template update without consuming revisions.
- `delete_card`
- `list_orders` — up to 50 Pix orders, paid first; `card_id` narrows it to one card.
- `check_order` — asks AbacatePay about an order whose webhook never arrived.
- `resume_image_sales` — sells AI pictures again after you fixed the OpenRouter key, its limit, the balance or the model.
- `refund_order` — returns a paid Pix in full (`confirm: true`) and puts the card back on the free version. For a pack of AI pictures, it takes the unused credits back.

### Handling a report

Reports land in the `denuncias` room: `room_read {"room": "denuncias"}` shows the reason, the URL, and the card id. Check it with `get_card`, then `delete_card` with the same id.

MCP authentication fails closed when `MCP_AUTH_TOKEN` is missing. Query-string tokens are not accepted.

## Data and privacy

- Published photos are public to anyone who has the card URL. Cards are `noindex`.
- A deleted card can stay in other edge caches for up to 5 minutes, and in a browser that already opened it.
- The edit token is returned once to the creator and stored only in that browser’s local storage, with the other cards made or opened there. A card without a password can only be edited or deleted with it (or by the MCP owner), and the browser may erase it on its own: Safari does after 7 days without a visit. The site asks for a password before a Pix and whenever the browser refuses to save the key.
- The database stores only a SHA-256 hash of the edit token.
- Recovery passwords use salted PBKDF2-SHA256; plaintext passwords are never stored.
- Password unlocks issue independent editor sessions that expire after 30 days.
- Rate limiting stores a salted daily hash of the connecting IP, never the raw IP. IPv6 is grouped by /64.
- Delete removes the D1 record and all known R2 objects.
- The text model only runs on request (a revision or a free prompt). It receives the prompt and current manifest, not the photo. The moderation model receives the photo and the text.

This is a pet-project baseline, not an abuse-proof anonymous image host. Automatic moderation makes mistakes, so reports need someone reading them. If abuse shows up, add Turnstile and WAF rules.

## Pix

R$ 9,90 once per card, through [AbacatePay](https://docs.abacatepay.com) API v2, removes the seal and unlocks two finishes (`snow`, `frame`). Everything else stays free. The price is `PRICE_CENTS` in `src/core/types.ts`; the browser never sends it.

Pix is off, with no payment UI and no legal pages, until the three seller vars and both secrets are set:

1. Read and approve the texts in `src/worker/legal.ts`, then fill `SELLER_NAME`, `SELLER_CNPJ` and `SELLER_CONTACT` in `wrangler.jsonc`. The pages show them.
2. Apply the migrations: `bun run db:remote`.
3. Create a v2 webhook for `https://<your-domain>/api/pix/webhook` with `transparent.completed`, `transparent.refunded`, `transparent.disputed` and `transparent.lost`, and its own secret of 32+ characters.
4. `wrangler secret put ABACATEPAY_WEBHOOK_SECRET`, then `wrangler secret put ABACATEPAY_API_KEY`. The key needs `TRANSPARENT:CREATE`, `TRANSPARENT:READ` and `REFUND:CREATE`.

Only AbacatePay unlocks a card: a signed webhook or, if none arrived, their own answer when the server asks (before a replacement charge, or with `check_order`). Either way it must match the stored charge id, the order, the card, the amount, and `metadata.app = "holocard"`, so other products can share the account: their events get a 2xx and change nothing. Orders outlive deleted cards. A payment for a deleted card, or a second payment for the same card, posts to the `pagamentos` room so the owner can refund it.

## AI pictures

For someone without a photo: 1 picture for R$ 2, 7 for R$ 10 or 15 for R$ 20 by Pix, drawn from a request in Portuguese and used as the photo of a card, on the home page and on `/caixinha`. The packs are `IMAGE_PACKS` in `src/core/types.ts`; the code is in `src/worker/images.ts` and `src/client/Images.tsx`.

`AI_IMAGES` has three values. `"off"`: no UI, no API and no mention in the legal pages. `"on"`: everything. `"no-sales"`: no pack is sold, but paid credits, pictures and the legal texts stay. Both of the last two need Pix on and `OPENROUTER_API_KEY`. To turn it on:

1. Read the texts for it in `src/worker/legal.ts`. They name OpenRouter and Google: change them if `IMAGE_MODEL` changes company.
2. Apply migration 0008: `bun run db:remote`. Always before deploying the code.
3. Deploy. The first deploy creates the `holocard-images` workflow.
4. `wrangler secret put OPENROUTER_API_KEY`, with a spending limit on the key itself.
5. Set `AI_IMAGES` to `"on"` in `wrangler.jsonc` and deploy again.

To stop after a sale, use `"no-sales"`, not `"off"`: `"off"` also hides credits that people paid for.

To go back to a version from before this feature, once packs were sold:

1. Deploy `"no-sales"` first and wait a day, so the open codes expire and late webhooks arrive.
2. Roll back the Worker. Leave migration 0008 in place: the older code ignores it.
3. Meanwhile, buyers have no access to their credits. They are safe in the database and return with the feature.
4. The older code still records the payment of a pack, but posts in `pagamentos` that the card was deleted and needs a refund. Before any refund, look at the order: R$ 2, 10 or 20 is a pack, not a deleted card. Refund it, or keep it if the feature is coming back.

- **Wallet.** There are no accounts. The browser makes a random key and sends it in `x-wallet-key`, a name that Cloudflare redacts in logs, and the server keeps its SHA-256 in `orders.card_id`. The private link `/#imagens=<key>` opens the same credits elsewhere; the site asks for confirmation before accepting one.
- **Credits.** No balance is stored: it is the credits of the paid orders minus their pictures that did not fail. So a repeated webhook adds nothing, a refund takes the unused credits of that pack only, and a failure gives the credit back by itself. A picture that was drawn and then refused does so up to three times in each pack. One conditional `INSERT` takes a credit, one picture at a time per wallet.
- **The job.** A Workflow draws, because a request only lives about 30 seconds after the phone leaves. It claims the row before the paid call, so a second run never pays twice. A job that died is given up after 6 minutes, and the credit returns.
- **Checks.** `MODERATION_MODEL` reads the request before the paid call and the picture after it, with extra rules for real people, known characters and brands. Without an explicit approval there is no picture and no charge.
- **Limits.** `DAILY_IMAGE_LIMIT` caps the paid calls a day for the whole site. At the cap, or while the provider or the safety check is out, no pack is sold. If OpenRouter refuses the key, its spending limit, the balance or the model, the sales stop and the `pagamentos` room gets one message. They come back when someone with credits gets a picture, or when you fix it and call `resume_image_sales`. There are also limits per wallet, per network and for refused requests.
- **Files.** A picture is private to its wallet and erased with its request by its owner, or after 30 days by the daily cron. Using it on a card makes a copy that belongs to the card.

## Cartão híbrido (card from one photo)

`/hibrido`: one photo and one phrase become a card where the person's own photo (never redrawn) stands in AI-painted scenery, with AI-made pieces in front and the phrase as real text. Code: `src/worker/hibrido-arte.ts` (the pipeline), `src/worker/hibrido.ts` (routes, lock, job), `src/core/hibrido.ts` (the page), `src/client/Hibrido.tsx`.

**Pay to unlock the link.** The card is drawn before any payment. Until a Pix of R$ 2,99 (`HYBRID_PRICE_CENTS`), only the device that made it sees the front: an HttpOnly cookie `hco_<id>` holds its edit key (never in a URL). Everyone else gets the locked back, a 404 on `/api/cards/:id`, `/denunciar/:id` and every `/media/:id/*` file, and a neutral preview image (`public/hibrido-trancado.jpg`). The stored and edge-cached page is always the locked one; the owner's page is rendered per request with `private, no-store`. After the Pix, the card republishes open for everyone, with the WhatsApp preview the creator's browser drew from the card.

**The pipeline**, about US$ 0.17 and 60–80 s, all through OpenRouter with `data_collection: deny` and `zdr: true`: a cheap read of the photo (`HYBRID_READ_MODEL`) that refuses blurred, dark, distant or empty photos before any picture; then `IMAGE_MODEL` three times: a matte of the people (retried once if a head is missing), the scenery, and the front pieces on a key colour. The Worker keys, places and checks the pixels itself (`src/worker/png.ts`, with `jpeg-js` for the JPEGs the model returns). Both pictures go through `MODERATION_MODEL` before publishing.

**Limits, because every unpaid card costs us:** 2 a minute per address (`HYBRID_LIMITER` binding), 4 a day per address, `DAILY_HYBRID_LIMIT` (150) a day for the site, 3 attempts per card for failures on our side (a refused photo cannot be retried). Unpaid cards are erased with their files after `HYBRID_UNPAID_DAYS` (7) by the daily cron.

**Funnel events:** `unlock_generated` (with cost), `unlock_pay_view`, `unlock_paid`, `unlock_share`; `hybrid_failed` with the reason; `card_cta_click` from the card's "Faça o seu" link (`/hibrido?de=cartao`, counted as `creator_start` from `hibrido-cartao`).

To turn it on: read its texts in `src/worker/legal.ts`; `bun run db:remote` for migration 0009; deploy (creates the `holocard-hybrids` workflow); set `HYBRID` to `"on"` and deploy again. It also needs Pix and `OPENROUTER_API_KEY`. For a local run without paid calls, `OPENROUTER_BASE_URL` points the pipeline at a stand-in.

## Caixinha

`/caixinha` is the same creator for doormen, cleaners, waste collectors, mail carriers and others who ask for a year-end tip. The published card gets a "Copiar Pix" button, a QR code and the name the payer should see. It is free, with no paid extras.

- The code is a static BR Code with no amount, built in `src/core/brcode.ts` with the person's key. Money goes straight to them: no AbacatePay, no totals, no way to know who paid or to refund.
- The key lives in the manifest (`pix`), so it is deleted with the card. It stays out of events, logs, tags, share text, revision history, the AI calls and MCP answers. Changing it takes an edit token. MCP edits and AI rewrites never do, but the MCP owner can still reach one: `set_card_password`, then opening the card on the site with that password.
- A new key can take up to 5 minutes to replace the old one in every edge cache.
- The address always ends in characters drawn by the server, also after a change, so nobody can take the link of a deleted caixinha and collect through it.
- The QR is drawn once, when the card is published, by [uqr](https://github.com/unjs/uqr) (MIT, no dependencies).
- The automatic check gets an extra rule for these cards only, so an honest request passes and a scam does not. Nobody verifies who owns the key: the card and the terms say so.

## Cartão profissional

`/profissional` makes a business card that works like a linktree: name, what the person does, a few words, and big buttons for WhatsApp, phone, Instagram, site, e-mail and address. Only the contacts the person fills in show up.

- The published page opens straight to the card and its buttons: no opening, no shimmer on load, and it never asks for the motion sensors. The card tilts and shines only under a finger or a mouse (pointer events, `PRO_SCRIPT` in `src/core/card.ts`).
- The contacts live in the manifest (`links`), each stored as `readLink` in `src/core/profissional.ts` reads it. The page builds every href from that value (`wa.me`, `tel:`, `mailto:`, `https://`), so nothing typed becomes a scheme of its own. No model writes or sees a link field.
- The contacts go through the same moderation as the rest of the text. A click on a button records `link_click` with its kind.
- Other cards cannot gain buttons through an edit, and the page only offers the azulejo template.

## WhatsApp roadmap

Reuse Concierge’s Meta HMAC verification, immediate webhook acknowledgement, Queue jobs, and outbound client. Store order/payment state in D1 or a Durable Object, not KV. The conversation collects the photo and prompt, opens provider-hosted payment, waits for the verified payment webhook, then returns the Holocard URL.

## Security invariants

- No model-authored HTML, CSS, JavaScript, Markdown HTML, or URL fields.
- All user text is escaped before rendering.
- Photos are published as JPEG only, checked by their bytes on the site and over MCP. The site converts PNG and WebP in the browser.
- MCP secrets fail closed and are compared without early exit.
- Remote MCP image downloads allow only public HTTPS hosts and are bounded to 8 MB while streaming.
- Every promise is awaited or passed to the Worker execution context.

## Development

```bash
bun run test
bun run check
bun run build
bun run deploy:dry
```

## Attribution

The holographic material interaction is inspired by Simon Goellner’s [poke-holo](https://poke-holo.simey.me/). Holocard uses an original gradient-only implementation and does not include Pokémon artwork, branding, card frames, or upstream GPL source/assets. See `NOTICE`.

MIT licensed.
