// The /profissional page: a business card that works like a linktree. No opening, no motion prompt.
import { azulejoColors } from "./azulejo";
import type { CardManifest } from "./types";

export const PRO_ACCENT = "aqua" as const;
/** Site background of the page. Also written in profissional.html, for the first paint. */
export const PRO_PAGE = azulejoColors({ accent: PRO_ACCENT, customColor: "" }).deep;
/** Keeps the job inside the 40 characters of the label on the card. */
export const ROLE_MAX = 40;
/** The list beside the card: a few groups, each a heading and its lines. */
export const SERVICE_GROUPS_MAX = 4;
export const SERVICE_ITEMS_MAX = 12;
export const SERVICE_TITLE_MAX = 40;
export const SERVICE_ITEM_MAX = 100;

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

/**
 * Links any card may carry under it, like a linktree: a label, one of the icons of the contacts
 * above (or a plain link) and where it goes. Every one opens in a new tab.
 */
export const CARD_LINK_ICONS = [...LINK_KINDS, "link"] as const;
export type CardLinkIcon = (typeof CARD_LINK_ICONS)[number];
export const CARD_LINKS_MAX = 8;
export const CARD_LINK_LABEL_MAX = 40;
export const CARD_LINK_ICON_LABELS: Record<CardLinkIcon, string> = { ...LINK_LABELS, telefone: "Telefone", link: "Link" };

/**
 * Where a card link may go, as it is stored and published, or null: http(s), or tel:/mailto: read
 * the way the contacts of a cartão profissional are. Anything else (javascript:, data:…) is refused.
 */
export function readCardLinkUrl(raw: string): string | null {
  const typed = raw.trim();
  const scheme = typed.match(/^(tel|mailto):(.*)$/i);
  if (scheme) {
    const tel = scheme[1].toLowerCase() === "tel";
    const value = readLink(tel ? "telefone" : "email", scheme[2]);
    return value && (tel ? `tel:+${value}` : `mailto:${value}`);
  }
  return readSite(typed);
}

export interface CardLinkItem {
  label: string;
  icon: CardLinkIcon;
  url: string;
}

/**
 * Links as typed in the editor or sent over MCP: empty rows left out, each url read by
 * readCardLinkUrl. Returns the first thing to fix as a string.
 */
export function readCardLinks(typed: Array<{ label: string; icon?: CardLinkIcon; url: string }>): CardLinkItem[] | string {
  const rows = typed.filter(({ label, url }) => label.trim() || url.trim());
  if (rows.length > CARD_LINKS_MAX) return `Um cartão pode ter até ${CARD_LINKS_MAX} links.`;
  const links: CardLinkItem[] = [];
  for (const { label, icon = "link", url } of rows) {
    const name = label.replace(/\s+/g, " ").trim();
    if (!name || name.length > CARD_LINK_LABEL_MAX) return `Dê a cada link um nome de até ${CARD_LINK_LABEL_MAX} letras.`;
    const href = readCardLinkUrl(url);
    if (!href) return `Confira o endereço do link “${name}”. Use um site (https://…), tel: ou mailto:.`;
    links.push({ label: name, icon, url: href });
  }
  return links;
}

/** The second line of a card link button: where it goes, without the noise of a URL. */
export function cardLinkDetail(url: string): string {
  if (url.startsWith("tel:+")) return linkDetail({ kind: "telefone", value: url.slice(5) });
  if (url.startsWith("mailto:")) return url.slice(7);
  return new URL(url).hostname.replace(/^www\./, "");
}

export type ServiceGroup = NonNullable<CardManifest["services"]>[number];

/** The headings the creator starts with. The person may rename them. */
export const SERVICE_HEADINGS = ["Serviços", "Modelos atendidos", "Onde atendo"] as const;

/**
 * Groups as typed in the creator: a heading and one item per line. Empty groups are left out.
 * Returns the first thing to fix as a string.
 */
export function readServices(typed: Array<{ title: string; text: string }>): ServiceGroup[] | string {
  const groups: ServiceGroup[] = [];
  for (const { title, text } of typed.slice(0, SERVICE_GROUPS_MAX)) {
    const items = text
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-•*·]\s*/, "").replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (!items.length) continue;
    const heading = title.replace(/\s+/g, " ").trim();
    if (!heading || heading.length > SERVICE_TITLE_MAX) return `Dê um título de até ${SERVICE_TITLE_MAX} letras para cada lista.`;
    if (items.length > SERVICE_ITEMS_MAX) return `Cada lista pode ter até ${SERVICE_ITEMS_MAX} linhas. Confira “${heading}”.`;
    if (items.some((item) => item.length > SERVICE_ITEM_MAX)) return `Cada linha pode ter até ${SERVICE_ITEM_MAX} letras. Confira “${heading}”.`;
    groups.push({ title: heading, items });
  }
  return groups;
}

export function proManifest(words: {
  name: string;
  role: string;
  about: string;
  links?: CardLink[];
  proPix?: CardManifest["proPix"];
  services?: ServiceGroup[];
}): CardManifest {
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
    ...(words.proPix && { proPix: words.proPix }),
    ...(words.services?.length && { services: words.services }),
  };
}

export function proShareText(name: string, role: string, url: string): string {
  return `${name}, ${role}. Os contatos estão no cartão ✨ ${url}`;
}
