# Holocard ✦

Turn one photo and one rough message into a personal, interactive holographic card.

Holocard has two deliberately separate layers:

- **Open core:** a deterministic card schema, three templates, a standalone HTML renderer, a CLI, examples, and an agent skill.
- **Managed app:** a Portuguese-first creator, Workers AI text refinement, two revisions, R2 hosting, D1 metadata, share previews, deletion controls, and a bearer-protected MCP endpoint.

The model never writes HTML. It returns a small validated manifest; the fixed renderer escapes every text field and produces the page.

## What Phase 1 includes

- Public photo, message, optional signature, and recovery-password creator, limited per IP/day.
- Browser-side photo optimization before upload.
- `aurora`, `confetti`, and `keepsake` templates.
- A URL derived from the card title plus random characters, so it cannot be guessed.
- A Christmas page at `/natal`, with its own look and link preview.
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

Payments are intentionally deferred. Phase 2 will add AbacatePay checkout/webhooks.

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

Creation and revisions use `@cf/openai/gpt-oss-120b` with Workers AI JSON Mode and are validated again with Zod. Creation has a deterministic fallback if AI is slow, unavailable, or past its daily budget; a failed revision keeps the card and is not counted.

Everything that becomes public (photo, text, custom address, social preview) first passes `MODERATION_MODEL`. Only an explicit approval publishes; an error asks the person to try again.

Daily limits live in `wrangler.jsonc`: `DAILY_CREATE_LIMIT` per visitor, `DAILY_AI_LIMIT` and `DAILY_MODERATION_LIMIT` for the whole site. A card with its social preview uses two moderation checks. Edits and previews stop at 80% of the moderation budget, so the rest is kept for new cards. A creation that fails on our side is not charged to the visitor, up to twice the limit in attempts. Setting a site-wide limit to `"0"` turns that model off.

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

### Handling a report

Reports land in the `denuncias` room: `room_read {"room": "denuncias"}` shows the reason, the URL, and the card id. Check it with `get_card`, then `delete_card` with the same id.

MCP authentication fails closed when `MCP_AUTH_TOKEN` is missing. Query-string tokens are not accepted.

## WhatsApp

Optional and off by default. [Tyxter](https://tyxter.com) is only the channel (number, webhook, sending); the conversation is fixed code in `src/worker/whatsapp.ts`, with no model answering people. The person sends a photo with a caption, taps the button to confirm, and gets the link. `APAGAR` drops a photo still waiting or being made; if there is none, it deletes their latest card.

1. Run `bun run db:remote` (migration `0008`).
2. In Tyxter, create an API key with `messages:read`, `messages:send` and `messages:write`, and register `https://<your-domain>/api/whatsapp` for `message.received` and `message.failed` (a card whose link never arrived is deleted).
3. Set the three secrets. Without all of them the route answers 404.

```bash
wrangler secret put TYXTER_API_KEY
wrangler secret put TYXTER_WEBHOOK_SECRET
wrangler secret put WHATSAPP_HASH_SECRET
```

`WHATSAPP_DAILY_CARDS` is per sender and `WHATSAPP_DAILY_REPLIES` is for everyone together; past the second, the bot goes silent. `"0"` stops it. Keep `WHATSAPP_HASH_SECRET` stable: changing it breaks `APAGAR` for older cards.

Tyxter reserves the words `cancel`, `cancelar`, `parar`, `sair`, `stop` and `unsubscribe`: whoever sends one alone stops getting any reply until you opt them back in there. Do not use them as instructions in the bot's texts or next to the number.

The database keeps a keyed hash of the sender, never the number. While waiting for the confirmation it does not keep the caption, which is read from Tyxter again at the tap. Once there is a card, the caption is stored with it, like a request made on the site, until the card is deleted. The photo is deleted from Tyxter after the tap. Photos nobody confirmed, and message texts, follow the retention you set in Tyxter.

## Data and privacy

- Published photos are public to anyone who has the card URL. Cards are `noindex`.
- A deleted card can stay in other edge caches for up to 5 minutes, and in a browser that already opened it.
- The edit token is returned once to the creator and stored only in that browser’s local storage.
- The database stores only a SHA-256 hash of the edit token.
- Recovery passwords use salted PBKDF2-SHA256; plaintext passwords are never stored.
- Password unlocks issue independent editor sessions that expire after 30 days.
- Rate limiting stores a salted daily hash of the connecting IP, never the raw IP. IPv6 is grouped by /64.
- Delete removes the D1 record and all known R2 objects.
- The text model receives the prompt and current manifest, not the photo. The moderation model receives the photo and the text.

This is a pet-project baseline, not an abuse-proof anonymous image host. Automatic moderation makes mistakes, so reports need someone reading them. If abuse shows up, add Turnstile and WAF rules.

## Payment roadmap

### Phase 2 — AbacatePay

Add an explicit order state machine in D1:

```text
created → awaiting_payment → paid → fulfilled
                      └────→ expired / refunded
```

The verified AbacatePay webhook—not browser redirects and not the LLM—must be the payment authority. Webhook event IDs must be claimed idempotently before fulfillment. Confirm AbacatePay’s supported settlement currencies before promising a literal USD 1 charge; the BRL 5 Pix price is the safe initial product assumption.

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
