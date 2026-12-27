// The /profissional page: a business card that works like a linktree. No opening, no motion prompt.
import { azulejoColors } from "./azulejo";
import type { CardManifest } from "./types";

export const PRO_ACCENT = "aqua" as const;
/** Site background of the page. Also written in profissional.html, for the first paint. */
export const PRO_PAGE = azulejoColors({ accent: PRO_ACCENT, customColor: "" }).deep;
/** Keeps the job inside the 40 characters of the label on the card. */
export const ROLE_MAX = 40;

/** In the order they show on the card. */
export const LINK_KINDS = ["whatsapp", "telefone", "instagram", "site", "email", "endereco"] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
export interface CardLink {
  kind: LinkKind;
  value: string;
}

export const LINK_LABELS: Record<LinkKind, string> = {
  whatsapp: "WhatsApp",
  telefone: "Ligar",
  instagram: "Instagram",
  site: "Site",
  email: "E-mail",
  endereco: "Endereço",
};

/** A phone with country code, digits only. 10 or 11 digits are a Brazilian number without it. */
function readPhone(raw: string): string | null {
  // "00" before a country code, or the "0" people still type before the DDD: (011) 91234-5678.
  const digits = raw.replace(/\D/g, "").replace(/^00/, "").replace(/^0(?=[1-9]{2}9?\d{8}$)/, "");
  const full = /^[1-9]{2}9?\d{8}$/.test(digits) ? `55${digits}` : digits;
  return /^[1-9]\d{9,14}$/.test(full) ? full : null;
}

function readSite(raw: string): string | null {
  const typed = raw.trim();
  if (!typed || typed.length > 200 || /\s/.test(typed)) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

/**
 * What the person typed, as it is stored and published, or null when it is not valid. The page
 * builds every link from this value alone, so nothing typed becomes a scheme of its own.
 */
export function readLink(kind: LinkKind, raw: string): string | null {
  const typed = raw.trim();
  switch (kind) {
    case "whatsapp":
    case "telefone":
      return readPhone(typed);
    case "instagram": {
      const handle = typed.replace(/^(?:https?:\/\/)?(?:www\.|m\.)?instagram\.com\//i, "").replace(/^@/, "").replace(/[/?#].*$/, "");
      return /^[a-zA-Z0-9._]{1,30}$/.test(handle) ? handle.toLowerCase() : null;
    }
    case "site":
      return readSite(typed);
    case "email":
      return typed.length <= 100 && /^[^\s@<>"'()]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(typed) ? typed : null;
    case "endereco":
      return typed.length >= 3 && typed.length <= 120 && !/[<>]/.test(typed) ? typed.replace(/\s+/g, " ") : null;
  }
}

export function linkHref({ kind, value }: CardLink): string {
  switch (kind) {
    case "whatsapp":
      return `https://wa.me/${value}`;
    case "telefone":
      return `tel:+${value}`;
    case "instagram":
      return `https://www.instagram.com/${value}/`;
    case "site":
      return value;
    case "email":
      return `mailto:${value}`;
    case "endereco":
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`;
  }
}

/** The second line of a button: what the person will reach. */
export function linkDetail({ kind, value }: CardLink): string {
  if (kind === "whatsapp" || kind === "telefone") {
    const br = value.match(/^55(\d{2})(\d{4,5})(\d{4})$/);
    return br ? `(${br[1]}) ${br[2]}-${br[3]}` : `+${value}`;
  }
  if (kind === "instagram") return `@${value}`;
  if (kind === "site") return value.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  return value;
}

export function proManifest(words: { name: string; role: string; about: string; links?: CardLink[] }): CardManifest {
  return {
    version: 1,
    locale: "pt-BR",
    template: "azulejo",
    accent: PRO_ACCENT,
    customColor: "#e72e83",
    frame: "silver",
    pattern: "none",
    occasion: words.role.trim(),
    title: words.name.trim(),
    message: words.about.trim(),
    signature: "",
    photoHeight: 56,
    photoPositionX: 50,
    photoPositionY: 25,
    links: words.links ?? [],
  };
}

export function proShareText(name: string, role: string, url: string): string {
  return `${name}, ${role}. Os contatos estão no cartão ✨ ${url}`;
}
