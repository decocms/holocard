// Pix keys and the static "copia e cola" code (BR Code, EMV MPM). Pure text in, text out:
// nothing here talks to a bank, so a valid code says nothing about who owns the key.

export type PixKeyKind = "cpf" | "cnpj" | "phone" | "email" | "random";

export interface PixKey {
  kind: PixKeyKind;
  /** The way banks register it: digits, +55 phones, lowercase email and random keys. */
  key: string;
}

export const PIX_KEY_LABELS: Record<PixKeyKind, string> = {
  cpf: "CPF",
  cnpj: "CNPJ",
  phone: "Celular",
  email: "E-mail",
  random: "Chave aleatória",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
/** Only mobile numbers can be a key. The first two digits are the area codes that exist. */
const PHONE = /^(?:\+?55)?0?((?:1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])9\d{8})$/;

/**
 * Every valid reading of what the person typed. None: not a Pix key. Two: 11 digits that
 * are both a valid CPF and a possible phone, and only the person knows which one it is.
 */
export function readPixKey(typed: string): PixKey[] {
  // Keys copied from chats and contacts bring invisible marks and other kinds of hyphen.
  const text = typed.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[\p{Pd}\u2212]/gu, "-").trim().toLowerCase();
  if (UUID.test(text)) return [{ kind: "random", key: text }];
  if (text.includes("@")) return text.length <= 77 && EMAIL.test(text) ? [{ kind: "email", key: text }] : [];

  const bare = text.replace(/[\s().\-/]/g, "").toUpperCase();
  const found: PixKey[] = [];
  if (hasCheckDigits(bare, /^\d{11}$/, 11)) found.push({ kind: "cpf", key: bare });
  if (hasCheckDigits(bare, /^[A-Z0-9]{12}\d\d$/, 9)) found.push({ kind: "cnpj", key: bare });
  const phone = bare.match(PHONE)?.[1];
  // "123.456.789-09" was written as a CPF: no need to ask.
  if (phone && !/^\d{3}\.\d{3}\.\d{3}-\d\d$/.test(text)) found.push({ kind: "phone", key: `+55${phone}` });
  // Nobody writes a CPF with the area code in parentheses.
  return /^\(/.test(text) ? found.filter(({ kind }) => kind === "phone") : found;
}

/** The reading of a key already in the registered form, which is never ambiguous. */
export function storedPixKey(key: string): PixKey | undefined {
  return readPixKey(key).find((reading) => reading.key === key);
}

/** For a person to check what they typed. */
export function formatPixKey({ kind, key }: PixKey): string {
  if (kind === "cpf") return key.replace(/^(...)(...)(...)(..)$/, "$1.$2.$3-$4");
  if (kind === "cnpj") return key.replace(/^(..)(...)(...)(....)(..)$/, "$1.$2.$3/$4-$5");
  if (kind === "phone") return key.replace(/^\+55(..)(.....)(....)$/, "($1) $2-$3");
  return key;
}

/**
 * CPF and CNPJ end in two check digits (modulo 11). Weights grow from the right, up to
 * `top`. New CNPJs may have letters, worth their ASCII code minus 48, like the digits.
 */
function hasCheckDigits(value: string, shape: RegExp, top: number): boolean {
  if (!shape.test(value) || /^(.)\1*$/.test(value)) return false;
  return [value.length - 2, value.length - 1].every((at) => {
    let sum = 0;
    for (let index = at - 1, weight = 2; index >= 0; index--, weight = weight === top ? 2 : weight + 1) {
      sum += (value.charCodeAt(index) - 48) * weight;
    }
    return Number(value[at]) === (sum % 11 < 2 ? 0 : 11 - (sum % 11));
  });
}

/** What fits in the code: no accents, only letters, digits and spaces. */
export function brText(value: string, max: number): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * The text a bank app reads, from the QR or pasted. No amount: the payer chooses it.
 * `***` is the standard "no reference", so nobody can tell who paid.
 */
export function brCode({ key, name }: { key: string; name: string }, city = "BRASIL"): string {
  const field = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;
  const body = [
    field("00", "01"),
    field("26", field("00", "br.gov.bcb.pix") + field("01", key)),
    field("52", "0000"),
    field("53", "986"),
    field("58", "BR"),
    field("59", brText(name, 25)),
    field("60", brText(city, 15)),
    field("62", field("05", "***")),
    "6304",
  ].join("");
  return body + crc16(body);
}

/** CRC16-CCITT-FALSE, as four hex digits. */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (let index = 0; index < text.length; index++) {
    crc ^= text.charCodeAt(index) << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
