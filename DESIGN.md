# Design System

## Direction

Holocard should feel like a small foil keepsake being opened in bright afternoon light: personal, physical, and immediately shareable. The page is one deep color, the color of the chosen theme, and the card is the brightest thing on it.

Anchor references:
- Simon Goellner’s poke-holo interaction for light-following material behavior, reimplemented without Pokémon trade dress.
- The decocms diagnostics cover for a gradient-only, asset-light holo stack.
- Contemporary gift packaging and lenticular postcards for framing, reveals, and tactile copy.

## Color

Use OKLCH tokens.

```css
:root {
  --color-bg: oklch(1 0 0);
  --color-surface: oklch(0.965 0.012 353);
  --color-ink: oklch(0.19 0.025 345);
  --color-muted: oklch(0.47 0.035 345);
  --color-primary: oklch(0.64 0.22 353);
  --color-primary-dark: oklch(0.49 0.19 353);
  --color-accent: oklch(0.79 0.13 196);
  --color-line: oklch(0.88 0.018 345);
}
```

These tokens dress the white panels (editor, dialogs). The page itself takes its color from the theme (`page` in `src/core/themes.ts`), up to the browser bars on a phone. Text on it is white, at 7:1 or more in every theme (a test checks it). Yellow `#ffd84d` carries the one call to action; WhatsApp green appears only after the card exists.

## Typography

- Display: Bricolage Grotesque Variable, with a system sans fallback.
- Interface and body: Atkinson Hyperlegible Next Variable, with a system sans fallback.
- Card messages may use the display family, but controls and metadata always use the interface family.
- Keep body lines between 55–72 characters. Balance display headings and use pretty wrapping for prose.

## Shape and Material

- Card aspect ratio: 5 / 7.
- Card corner radius: 5% of card width.
- Controls: 12–16px radius, never pill-shaped except compact status labels.
- Borders are quiet full outlines. No colored side stripes.
- Holographic layers use gradients, masks, blend modes, and pointer-position variables. The effect must not depend on external texture assets.
- Avoid decorative glass panels. The card itself is the material object; surrounding UI stays crisp.

## Layout

One screen: headline, photo, message, and theme on one side, the live card on the other. On a phone the card comes right below the headline, with the controls under it. The preview is laid out at the published size and scaled down, so lines break where they will break for the person who opens it. After publishing, the same place shows the card and one dominant WhatsApp button; every other control stays folded under “Ajustar”.

The public card route is single-purpose: one centered card, the recipient message, and, only after it is opened, the WhatsApp button with two quiet links below (make another, report). Nothing competes with the gift before that.

A caixinha (`/caixinha`) keeps both screens and adds one thing to each: the Pix key in the form, and a white Pix panel after the card on the public page, which then scrolls. On a phone the copy button shows on the first screen and the QR code comes after it; on a wide screen the panel stands beside the card. Page color: cardboard brown, `#7d3a00`.

## Motion

- Pointer tilt uses requestAnimationFrame with exponential easing and no overshoot.
- Glare follows the pointer directly while rotation eases behind it.
- Touch devices receive a slow idle foil drift; no device-orientation permission in Phase 1.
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
