import type { CardManifest } from "./types";

interface Theme extends Pick<CardManifest, "template" | "accent" | "frame" | "pattern" | "occasion" | "title"> {
  label: string;
  /** Shown while the person has not written anything. Never published. */
  example: string;
  /** Site background while this theme is on. White text must read well on it. */
  page: string;
}

/** Each theme has its own accent, so the accent of a card also says which page color fits it. */
export const CARD_THEMES = {
  natal: {
    label: "Natal",
    page: "#9b1420",
    template: "aurora",
    accent: "natal",
    frame: "gold",
    pattern: "stars",
    occasion: "É Natal",
    title: "Feliz Natal!",
    example: "A gente chega dia 24, com a rabanada e as histórias de sempre. Que saudade de vocês!",
  },
  "ano-novo": {
    label: "Ano-novo",
    page: "#14204f",
    template: "aurora",
    accent: "sun",
    frame: "gold",
    pattern: "sparkles",
    occasion: "Vem aí",
    title: "Feliz ano novo!",
    example: "Que venha um ano leve, com mais encontro e menos correria. Conta comigo!",
  },
  aniversario: {
    label: "Aniversário",
    page: "#5a1fa3",
    template: "confetti",
    accent: "violet",
    frame: "prism",
    pattern: "none",
    occasion: "É o seu dia",
    title: "Feliz aniversário!",
    example: "Você ri mais alto que todo mundo na mesa, e a festa é melhor por isso. O primeiro pedaço é seu.",
  },
  amor: {
    label: "Amor",
    page: "#a60f57",
    template: "keepsake",
    accent: "rose",
    frame: "pearl",
    pattern: "waves",
    occasion: "Para você",
    title: "Eu amo você",
    example: "Ainda guardo a mensagem do nosso primeiro dia. Eu escolheria você de novo.",
  },
  obrigado: {
    label: "Obrigado",
    page: "#0b5743",
    template: "aurora",
    accent: "mint",
    frame: "copper",
    pattern: "waves",
    occasion: "De coração",
    title: "Valeu por tudo!",
    example: "Você apareceu na hora em que eu mais precisei. Eu não esqueço.",
  },
  amizade: {
    label: "Amizade",
    page: "#0a5480",
    template: "aurora",
    accent: "aqua",
    frame: "silver",
    pattern: "rays",
    occasion: "Nossa amizade",
    title: "Que sorte ter você!",
    example: "A gente pode passar meses sem se ver. É só sentar que a conversa continua.",
  },
} as const satisfies Record<string, Theme>;

export type CardTheme = keyof typeof CARD_THEMES;

export function isCardTheme(value: unknown): value is CardTheme {
  return typeof value === "string" && Object.hasOwn(CARD_THEMES, value);
}

/**
 * The card exactly as the person wrote it, in the look of the theme. The site previews
 * this and the Worker publishes it, after checking it against the schema.
 */
export function themedManifest(
  theme: CardTheme,
  words: { message: string; title?: string; signature?: string },
): CardManifest {
  const { template, accent, frame, pattern, occasion, title } = CARD_THEMES[theme];
  return {
    version: 1,
    locale: "pt-BR",
    template,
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
    photoPositionY: 50,
  };
}
