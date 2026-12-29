import { describe, expect, test } from "bun:test";
import { parseManifest, renderCardDocument, renderCardMarkup, slugify } from "../src/core/card";
import type { CardManifest } from "../src/core/types";

const manifest: CardManifest = {
  version: 1,
  locale: "pt-BR",
  template: "aurora",
  accent: "rose",
  customColor: "#e72e83",
  frame: "silver",
  pattern: "none",
  title: "Feliz aniversário, Tally!",
  message: "Que o seu novo ano seja lindo.",
  signature: "Com carinho, Gui",
  occasion: "Hoje é dia de celebrar",
  photoHeight: 56,
  photoPositionX: 50,
  photoPositionY: 50,
};

describe("slugify", () => {
  test("creates readable Portuguese slugs", () => {
    expect(slugify("Parabéns, Júlia & Flávio!")).toBe("parabens-julia-flavio");
  });
});

describe("manifest validation", () => {
  test("rejects unknown templates", () => {
    expect(() => parseManifest({ ...manifest, template: "model-authored-html" })).toThrow();
  });

  test("rejects oversized messages", () => {
    expect(() => parseManifest({ ...manifest, message: "x".repeat(421) })).toThrow();
  });

  test("rejects invalid locale and photo proportions", () => {
    expect(() => parseManifest({ ...manifest, locale: "brasil" })).toThrow();
    expect(() => parseManifest({ ...manifest, photoHeight: 90 })).toThrow();
    expect(() => parseManifest({ ...manifest, photoPositionY: 120 })).toThrow();
    expect(() => parseManifest({ ...manifest, customColor: "pink" })).toThrow();
    expect(() => parseManifest({ ...manifest, frame: "plastic" })).toThrow();
    expect(() => parseManifest({ ...manifest, pattern: "pokemon" })).toThrow();
  });
});

describe("renderer", () => {
  test("escapes all user-authored fields", () => {
    const html = renderCardMarkup(
      {
        ...manifest,
        title: "<script>alert(1)</script>",
        message: `hello <img src=x onerror="alert(1)">`,
      },
      "https://example.com/photo.jpg",
    );
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
  });

  test("renders complete SEO metadata and a fixed template", () => {
    const html = renderCardDocument(manifest, {
      photoUrl: "https://example.com/photo.jpg",
      socialImageUrl: "https://example.com/social.jpg",
      canonicalUrl: "https://example.com/feliz-aniversario-tally",
      productUrl: "https://example.com",
    });
    expect(html).toContain('<meta property="og:image" content="https://example.com/social.jpg"');
    expect(html).toContain('<link rel="canonical" href="https://example.com/feliz-aniversario-tally"');
    expect(html).toContain('<link rel="icon" href="https://example.com/favicon.svg"');
    expect(html).toContain('data-template="aurora"');
    expect(html).toContain("prefers-reduced-motion");
    expect(html).toContain('class="holo-flip-toggle"');
    expect(html).toContain('class="holo-face holo-face--back"');
    expect(html).toContain('class="holo-back-logo"');
    expect(html).toContain('class="holo-chip" href="https://example.com"');
    expect(html).toContain('data-frame="silver"');
    expect(html).toContain('data-pattern="none"');
    expect(html).toContain('class="holo-reveal-button"');
    expect(html).toContain("Tem um cartão para você.");
    expect(html).toContain("Deslize para abrir");
    expect(html).toContain("finishRevealSwipe");
    expect(html).not.toContain('addEventListener("click", openPublishedCard');
    expect(html).toContain('class="holo-published-card" inert');
    // A card exported by the CLI has no site around it.
    expect(html).not.toContain('<nav class="card-actions"');
  });

  test("hosted cards offer WhatsApp, a new card and the report link, all escaped", () => {
    const html = renderCardDocument(manifest, {
      photoUrl: "https://example.com/photo.jpg",
      canonicalUrl: "https://example.com/feliz",
      actions: { createUrl: 'https://example.com/?de=cartao"><b>', reportUrl: "https://example.com/denunciar/1" },
    });
    expect(html).toContain("https://wa.me/?text=Olha%20este");
    expect(html).toContain(encodeURIComponent("https://example.com/feliz"));
    expect(html).toContain('href="https://example.com/denunciar/1"');
    expect(html).not.toContain('"><b>');
    // Recipients by default: WhatsApp hidden, "make your own" is the main button.
    expect(html).toContain('rel="noopener" hidden>Mandar no WhatsApp');
    expect(html).toContain('class="card-action-primary" data-event="card_cta_click"');
  });

  test("only the browser that made the card gets the WhatsApp button back", () => {
    const html = renderCardDocument(manifest, {
      photoUrl: "https://example.com/photo.jpg",
      actions: { createUrl: "https://example.com/", reportUrl: "https://example.com/denunciar/abc" },
    });
    const script = html.match(/<\/nav>\s*<script>(.*?)<\/script>/s)?.[1] ?? "";
    const run = (stored: Record<string, unknown>) => {
      const whatsapp = { hidden: true };
      const create = { classList: { removed: "", remove(name: string) { this.removed = name; } } };
      const nav = {
        querySelector: (selector: string) =>
          ({ ".card-action-quiet": { pathname: "/denunciar/abc" }, ".card-action-whatsapp": whatsapp, ".card-action-primary": create })[selector],
      };
      const localStorage = { getItem: (key: string) => (key in stored ? JSON.stringify(stored[key]) : null) };
      new Function("document", "localStorage", script)({ currentScript: { previousElementSibling: nav } }, localStorage);
      return { shown: !whatsapp.hidden, demoted: create.classList.removed === "card-action-primary" };
    };
    expect(run({})).toEqual({ shown: false, demoted: false });
    expect(run({ "holocard:cards": [{ id: "other" }] })).toEqual({ shown: false, demoted: false });
    expect(run({ "holocard:cards": [{ id: "other" }, { id: "abc" }] })).toEqual({ shown: true, demoted: true });
    expect(run({ "holocard:last-card": { id: "abc" } })).toEqual({ shown: true, demoted: true });
  });
});
