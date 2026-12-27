// "Ver como chega": the card as the person who opens the link sees it, built here and never sent.
import { renderCardDocument } from "@/core/card";
import { readServices } from "@/core/profissional";
import { type CardTheme, phraseOf, themedManifest } from "@/core/themes";
import type { CardManifest } from "@/core/types";
import { type CaixinhaDraft, caixinhaPreview, readPixDraft } from "./Caixinha";
import { type ProDraft, proPreview } from "./Profissional";

export interface Shown {
  manifest: CardManifest;
  /** Nothing typed yet: a made-up card of this kind. */
  example: boolean;
  /** The QR code is of a key nobody can own (example.com is reserved). */
  fakePix: boolean;
}

const FAKE_PIX = { key: "pix@example.com", name: "Exemplo" };

export function themeShown(theme: CardTheme, words: { message: string; title: string; signature: string }, photo: boolean): Shown {
  const example = !photo && !words.message.trim() && !words.title.trim() && !words.signature.trim();
  const manifest = themedManifest(theme, {
    message: phraseOf(theme, words.message),
    title: words.title,
    signature: example ? "Com carinho, Tia Lu" : words.signature,
  });
  return { manifest, example, fakePix: false };
}

export function caixinhaShown(draft: CaixinhaDraft, photo: boolean): Shown {
  const example = !photo && !draft.name.trim() && draft.message === null && !draft.pix.typed.trim();
  const pix = readPixDraft(draft.pix);
  const own = typeof pix !== "string" && draft.pix.name.trim();
  const manifest = {
    ...caixinhaPreview(example ? { ...draft, name: "Seu Raimundo" } : draft),
    pix: own ? { key: pix.key, name: draft.pix.name.trim() } : FAKE_PIX,
  };
  return { manifest, example, fakePix: !own };
}

const EXAMPLE_PRO: ProDraft = {
  name: "Beto Climatização",
  role: "Técnico de ar-condicionado",
  about: "Instalação, limpeza e conserto de ar-condicionado. Atendo com hora marcada, de segunda a sábado.",
  links: { whatsapp: "(21) 90000-0000", telefone: "", instagram: "", site: "", email: "", endereco: "Tijuca, Rio de Janeiro" },
  pix: { typed: "", name: "" },
  services: [
    { title: "Serviços", text: "Instalação\nLimpeza e higienização\nRecarga de gás\nConserto" },
    { title: "Modelos atendidos", text: "Split\nJanela\nPiso-teto" },
    { title: "Onde atendo", text: "Tijuca\nVila Isabel\nMéier\nGrajaú" },
  ],
};

export function proShown(draft: ProDraft, photo: boolean): Shown {
  const example =
    !photo &&
    !draft.name.trim() &&
    !draft.role.trim() &&
    !draft.about.trim() &&
    !draft.pix.typed.trim() &&
    Object.values(draft.links).every((value) => !value.trim()) &&
    draft.services.every(({ text }) => !text.trim());
  const shown = example ? EXAMPLE_PRO : draft;
  const pix = readPixDraft(shown.pix);
  const services = readServices(shown.services);
  const manifest: CardManifest = {
    ...proPreview(shown),
    // A pro card without a Pix shows none; the example shows one, so you see where it goes.
    ...(example
      ? { proPix: { ...FAKE_PIX, name: EXAMPLE_PRO.name } }
      : typeof pix !== "string" && { proPix: { key: pix.key, name: shown.pix.name.trim() || shown.name.trim() || "Seu nome" } }),
    ...(typeof services !== "string" && services.length && { services }),
  };
  return { manifest, example, fakePix: example };
}

/** Same page as the published card, minus the links under it, and with no way to send anything. */
export function previewDocument(manifest: CardManifest, photoUrl: string, origin: string): string {
  const csp = [
    "default-src 'none'",
    `img-src ${origin} data:`,
    `font-src ${origin}`,
    "style-src 'unsafe-inline'",
    "script-src 'unsafe-inline'",
    // The card counts its opening and clicks: a preview must not.
    "connect-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  // socialImageUrl "": the photo is a data URL; og:image and JSON-LD would copy it three more times.
  // The click guard: a link would load the site (or wa.me) inside this frame instead of the card.
  // Esc inside the frame never reaches the dialog's page, so the frame asks it to close.
  return renderCardDocument(manifest, { photoUrl, productUrl: origin, socialImageUrl: "" }).replace(
    "<head>",
    `<head>\n  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <script>addEventListener("click", (event) => event.target.closest?.("a[href]") && event.preventDefault(), true);
  addEventListener("keydown", (event) => event.key === "Escape" && parent.postMessage("preview-close", "*"))</script>`,
  );
}

export const previewKind = (caixinha: boolean, pro: boolean, theme: CardTheme) =>
  caixinha ? "caixinha" : pro ? "profissional" : theme === "natal" ? "natal" : "normal";
