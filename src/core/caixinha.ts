// The /caixinha page: a card that asks for the year-end tip, with the person's own Pix.
import { azulejoColors } from "./azulejo";
import type { CardManifest } from "./types";

/** Site background of the page. Also written in caixinha.html, for the first paint. */
export const CAIXINHA_PAGE = azulejoColors({ accent: "caixinha", customColor: "" }).deep;

const ASK = "Se quiser deixar uma caixinha, agradeço de coração. Se não der, tudo bem. Boas festas!";

/** The message follows the job until the person writes their own. */
export const CAIXINHA_JOBS = {
  correio: { label: "Correio", message: `Foi um ano levando cartas e pacotes até a sua porta. ${ASK}` },
  portaria: { label: "Portaria", message: `Mais um ano de bom dia e boa noite na portaria. ${ASK}` },
  limpeza: { label: "Limpeza", message: `Foi um ano cuidando da limpeza com capricho. ${ASK}` },
  coleta: { label: "Coleta de lixo", message: `Passei na sua rua o ano inteiro, com sol ou com chuva. ${ASK}` },
  entregas: { label: "Entregas", message: `Foi um ano de entregas, sempre até o seu portão. ${ASK}` },
  outro: { label: "Outro", message: `Foi bom trabalhar para vocês este ano. ${ASK}` },
} as const;

export type CaixinhaJob = keyof typeof CAIXINHA_JOBS;

/** Keeps "Caixinha · trabalho" inside the 40 characters of the label on the card. */
export const JOB_MAX = 29;

export function caixinhaManifest(words: {
  name: string;
  job: string;
  message: string;
  pix?: CardManifest["pix"];
}): CardManifest {
  const job = words.job.trim();
  return {
    version: 1,
    locale: "pt-BR",
    template: "azulejo",
    accent: "caixinha",
    customColor: "#e72e83",
    frame: "gold",
    pattern: "sparkles",
    occasion: job ? `Caixinha · ${job}` : "Caixinha",
    title: words.name.trim(),
    message: words.message.trim(),
    signature: "",
    photoHeight: 56,
    photoPositionX: 50,
    photoPositionY: 25,
    ...(words.pix && { pix: words.pix }),
  };
}

/** Sent with the link, by the owner or by whoever passes it on. The Pix key stays on the card. */
export function caixinhaShareText(name: string, url: string): string {
  return `Caixinha de fim de ano: ${name} ✨ Se quiser contribuir, o Pix está no cartão: ${url}`;
}
