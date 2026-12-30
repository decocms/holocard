# Design System

## Direction

Azulejo: the card is a wall of tiles around a photo. Flat shapes, hard edges, few colors, and some tiles cut out to show foil. The photo is never covered. The page is the same wall in two dark tones of the theme, so the card is the brightest thing on it.

Anchor references:
- Brazilian modernist tile walls, as an idea only: one module, repeated and turned. Every shape here is our own drawing; do not trace a real panel and do not name an artist.
- Simon Goellner’s poke-holo interaction for light-following material behavior, reimplemented without Pokémon trade dress.
- Lenticular postcards for the reveal and the tilt.

## One source

`src/core/azulejo.ts` draws everything: palettes, shapes, the tiles of the card, its back, the closed cover, the wall of the page and the WhatsApp preview image. Change it there, never in a copy. The older templates (`aurora`, `confetti`, `keepsake`) are frozen: published cards keep them, and `tests/legacy-cards.test.ts` fails if one byte of their output changes.

## Color

Six colors per theme, written in OKLCH and turned into hex by the code:

| Token | Use |
|---|---|
| `--deep` | the page, the browser bars; white text at 7:1 or more |
| `--mid` | the shapes of the wall, over `--deep` |
| `--dark` | text on light panels, tile grounds, borders |
| `--hot` | the loud shapes; never behind or as text |
| `--pale` | the text block of the card, soft panels |
| `--pop` | the one call to action |

Panels are white with `--dark` text. WhatsApp green appears only after the card exists. A color picked by hand gives only its hue; lightness stays ours, so the words always read (a test checks all pairs at 4.5:1).

## Tiles

Each theme has its own family of four shapes (tree, star, ball and bell for Christmas; box, coin and bow for a caixinha). A tile is one shape in one color on one ground, on a 100 by 100 grid, and may be turned unless it has a right way up. The card is 5 by 7 tiles: the first column beside the photo, the last beside the words, the photo 4 tiles wide and 3 to 5 tall. The seal `holocard ✦` is the last tile of a free card; a paid card has an ordinary tile there.

## Foil

Foil lives in the holes of the tiles, behind the drawing: a rainbow, a band of light and fine glitter. It shows at rest, drifts slowly, and follows the pointer or the tilt. At least two foil tiles on the first column and two on the last. The paid frame is the same foil around the card.

### Photo in layers

The owner can draw the photo of one card as layers (admin MCP `set_photo_layers`, or `scripts/photo-layers.ts`): a scenery behind, the person cut out by a mask, ornaments in front. Only the photo changes; tiles, words and layout stay. Each layer slides with the tilt by its depth and has its own foil, masked to where it shines. If any file fails, the flat photo is the card again. The layout may also carry a 5:7 back for the card; a layout can be that back alone with no layers, which is what a photo swap leaves. The WhatsApp preview stays one flat picture (`set_social_image`).

## Typography

- One family: Anybody (OFL, `public/fonts`), variable in weight and width. Latin only on the first load; `latin-ext` arrives when a name needs it.
- Each line of the title on the card is set to the full width of the block by changing its width axis (50% to 150%), then its size. Titles split into one, two or three even lines.
- Interface: weight 500 to 750 at normal width; buttons 850, a little wider. Nothing under 15px.
- `font-display: swap` with a fallback of matched width, so the page does not jump.

## Shape

- Square corners everywhere: buttons, fields, panels, dialogs. The card alone has a small radius, 2.4% of its width.
- Rows of a panel are split by 1px lines in `--dark`, like grout. No shadows, except under the card.
- Dialogs open with a strip of the wall on top.

## Layout

One screen: headline, photo, message, and theme on one side, the live card on the other. On a phone the card comes right below the headline, with the controls under it. Themes are picked as tiny real cards, with the person’s own photo. Until there is one, each theme, and each job on /caixinha, shows its own porcelain animal (`public/exemplos`), which is published if no photo is chosen. The page invites a photo first: it makes the better card. The phrase of the theme is published when the person writes none. The inside of the card is always laid out at 500 by 700 and scaled as one picture, so lines break where they will break for the person who opens it. After publishing, the same place shows the card and one dominant WhatsApp button; every other control stays folded under “Ajustar”.

The public card route is single-purpose: one centered card, the recipient message, and, only after it is opened, the WhatsApp button with two quiet links below (make another, report). Nothing competes with the gift before that.

Any card may carry up to 8 links under it, like a linktree: the same buttons as the contacts of a cartão profissional (white panel, icon tile, label and where it goes). Sites open in a new tab; `tel:` and `mailto:` open the phone or mail app from the same one. The creation forms offer them folded under “Links embaixo do cartão (opcional)”, and Ajustar edits them. On most cards they sit under the action links, hidden until the card opens, and the page then scrolls like a caixinha's; on a cartão profissional they join the contacts.

A caixinha (`/caixinha`) keeps both screens and adds one thing to each: the Pix key in the form, and a white Pix panel after the card on the public page, which then scrolls. On a phone the copy button shows on the first screen and the QR code comes after it; on a wide screen the panel stands beside the card. Its color is cardboard brown.

A cartão profissional (`/profissional`) may add a list of services (groups with a heading and bullets, such as "Serviços", "Modelos atendidos", "Onde atendo") and the professional's own Pix (QR code and “Copiar Pix copia e cola”, no amount). That is not a caixinha: no tip, no fees, no payment flow. On a phone they stack under the contacts, the list first and the copy button before the QR; from 860px the Pix joins the contacts beside the card, and from 1200px the list takes a third column on the right.

While the paid AI pictures are on, a white tile “Criar com IA” sits under the photo tile and opens one dialog: packs, Pix, request, picture. The price is on the tile. The result becomes the photo of the card like any other.

The preview image for WhatsApp repeats the photo, the title and the tiles, big enough to be known at 280px wide.

## Motion

- Pointer tilt uses requestAnimationFrame with exponential easing and no overshoot.
- Glare follows the pointer directly while rotation eases behind it.
- Foil drifts slowly on its own; no device-orientation permission in Phase 1.
- `prefers-reduced-motion: reduce` removes tilt, entrance motion, and idle drift while retaining the static foil palette.
- Interface transitions stay between 150–250ms.

## States

Every control needs default, hover, focus-visible, active, disabled, loading, and error states. The creator needs explicit empty, image-processing, generating, published, revision-limit, rate-limit, and deleted states.

## Accessibility

- Body text contrast is at least 4.5:1; primary reading text targets 7:1.
- The card remains legible with all blend modes or motion disabled.
- Decorative foil layers are `aria-hidden`.
- Upload supports keyboard file selection and clear format/size help.
- Share and delete actions return visible status messages through an `aria-live` region.
