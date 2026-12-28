import { type CardTheme, isCardTheme } from "./themes";
import { CardManifestSchema, MESSAGE_MAX } from "./types";

export interface Prefill {
  theme?: CardTheme;
  title?: string;
  message?: string;
  signature?: string;
  /** There was a phrase, but it does not fit on a card. */
  messageTooLong?: boolean;
}

/**
 * The card an agent wrote for its human, from the URL fragment, which browsers do not send
 * to servers: #tema=natal&titulo=...&frase=...&assina=... (documented in public/llms.txt).
 * Anyone can write such a link: fields that do not fit are dropped, and the photo, the
 * consent and the password are never read from it. Null when there is nothing to use.
 */
export function readPrefill(hash: string): Prefill | null {
  const fields = new URLSearchParams(hash.replace(/^#/, ""));
  const { title, message, signature } = CardManifestSchema.shape;
  const line = (name: string) => (fields.get(name) ?? "").replace(/\s+/g, " ").trim();
  const theme = fields.get("tema");
  const text = message.max(MESSAGE_MAX).safeParse((fields.get("frase") ?? "").replace(/\r\n?/g, "\n"));
  const prefill: Prefill = {
    theme: isCardTheme(theme) ? theme : undefined,
    title: title.safeParse(line("titulo")).data,
    message: text.data,
    signature: signature.safeParse(line("assina")).data || undefined,
    messageTooLong: text.error?.issues.some(({ code }) => code === "too_big") || undefined,
  };
  return Object.values(prefill).some(Boolean) ? prefill : null;
}
