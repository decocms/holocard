import { azulejoColors } from "./azulejo";
import type { CardManifest } from "./types";

interface Theme extends Pick<CardManifest, "accent" | "frame" | "pattern" | "occasion" | "title"> {
  label: string;
  /** The phrase of the card, shown and published, when the person writes nothing. */
  example: string;
  /** Site background while this theme is on. White text must read well on it. */
  page: string;
}

const pageOf = (accent: CardManifest["accent"]) => azulejoColors({ accent, customColor: "" }).deep;

/**
 * Each theme has its own accent, which picks the tiles and the colors in azulejo.ts. Frame and
 * pattern only show if the person changes the card to one of the older templates.
 */
export const CARD_THEMES = {
  natal: {
    label: "Natal",
    page: pageOf("natal"),
    accent: "natal",
    frame: "gold",
    pattern: "stars",
    occasion: "É Natal",
    title: "Feliz Natal!",
    example: "Que a sua casa fique cheia de gente querida, comida boa e muita alegria. Boas festas!",
  },
  "ano-novo": {
    label: "Ano-novo",
    page: pageOf("sun"),
    accent: "sun",
    frame: "gold",
    pattern: "sparkles",
    occasion: "Vem aí",
    title: "Feliz ano novo!",
    example: "Que o ano novo traga saúde, sorte e muitos motivos para comemorar. Tim-tim!",
  },
  aniversario: {
    label: "Aniversário",
    page: pageOf("violet"),
    accent: "violet",
    frame: "prism",
    pattern: "none",
    occasion: "É o seu dia",
    title: "Feliz aniversário!",
    example: "Que o seu dia seja lindo, com muito carinho, risada e bolo. Parabéns!",
  },
  amor: {
    label: "Amor",
    page: pageOf("rose"),
    accent: "rose",
    frame: "pearl",
    pattern: "waves",
    occasion: "Para você",
    title: "Eu amo você",
    example: "Com você, até um dia comum fica bonito. Quero viver muitos outros ao seu lado.",
  },
  obrigado: {
    label: "Obrigado",
    page: pageOf("mint"),
    accent: "mint",
    frame: "copper",
    pattern: "waves",
    occasion: "De coração",
    title: "Valeu por tudo!",
    example: "Sua ajuda fez toda a diferença. Que a vida devolva esse carinho em dobro!",
  },
  amizade: {
    label: "Amizade",
    page: pageOf("aqua"),
    accent: "aqua",
    frame: "silver",
    pattern: "rays",
    occasion: "Nossa amizade",
    title: "Que sorte ter você!",
    example: "Amizade boa é assim: pode passar o tempo que for, a risada continua a mesma.",
  },
} as const satisfies Record<string, Theme>;

export type CardTheme = keyof typeof CARD_THEMES;

export function isCardTheme(value: unknown): value is CardTheme {
  return typeof value === "string" && Object.hasOwn(CARD_THEMES, value);
}

/** What goes on the card: the person's words or, without any, the phrase of the theme. */
export const phraseOf = (theme: CardTheme, written: string): string =>
  written.trim() || CARD_THEMES[theme].example;

/**
 * The card exactly as the person wrote it, in the look of the theme. The site previews
 * this and the Worker publishes it, after checking it against the schema.
 */
export function themedManifest(
  theme: CardTheme,
  words: { message: string; title?: string; signature?: string },
): CardManifest {
  const { accent, frame, pattern, occasion, title } = CARD_THEMES[theme];
  return {
    version: 1,
    locale: "pt-BR",
    template: "azulejo",
    accent,
    customColor: "#e72e83",
    frame,
    pattern,
    occasion,
    title: words.title?.trim() || title,
    message: words.message.trim(),
    signature: words.signature?.trim() ?? "",
    photoHeight: 56,
    photoPositionX: 50,
    photoPositionY: 25, // in a tall photo, faces are above the middle
  };
}
