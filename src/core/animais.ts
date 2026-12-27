import type { CardTheme } from "./themes";

/**
 * The porcelain animals in public/exemplos, by a stable id. An agent picks one with
 * `animal` and publishes without a photo: the same picture the site uses when there is none.
 * `file` is the name in public/exemplos: `.webp` and `-160.webp` to show, `.jpg` to publish.
 */
export const ANIMAIS = [
  { id: "gato-cachorro-amizade", name: "Gato e cachorro abraçados", theme: "amizade", file: "amizade" },
  { id: "araras-amor", name: "Araras apaixonadas com um coração", theme: "amor", file: "amor" },
  { id: "tucano-aniversario", name: "Tucano de chapéu de festa com bolo", theme: "aniversario", file: "aniversario" },
  { id: "capivara-ano-novo", name: "Capivara de coroa brindando", theme: "ano-novo", file: "ano-novo" },
  { id: "caramelo-natal", name: "Vira-lata caramelo de gorro com presente", theme: "natal", file: "natal" },
  { id: "coelho-obrigado", name: "Coelho com buquê de flores", theme: "obrigado", file: "obrigado" },
  { id: "tatu-caixinha", name: "Tatu de uniforme com presente", theme: "caixinha", file: "caixinha" },
  { id: "onca-coleta", name: "Onça da coleta de lixo", theme: "caixinha", file: "caixinha-coleta" },
  { id: "cachorro-correio", name: "Cachorro carteiro com carta", theme: "caixinha", file: "caixinha-correio" },
  { id: "tucano-entregas", name: "Tucano entregador de moto", theme: "caixinha", file: "caixinha-entregas" },
  { id: "capivara-limpeza", name: "Capivara da limpeza com vassoura", theme: "caixinha", file: "caixinha-limpeza" },
  { id: "gato-caixinha", name: "Gato de avental com presente", theme: "caixinha", file: "caixinha-outro" },
  { id: "coruja-portaria", name: "Coruja porteira com presente", theme: "caixinha", file: "caixinha-portaria" },
] as const satisfies ReadonlyArray<{ id: string; name: string; theme: CardTheme | "caixinha"; file: string }>;

export type Animal = (typeof ANIMAIS)[number];

export const findAnimal = (id: unknown): Animal | undefined => ANIMAIS.find((animal) => animal.id === id);

// ponytail: the dates of the year borrow an animal until their own porcelain ones are drawn.
// Then add those to ANIMAIS (and public/exemplos) and drop the line here.
const BORROWED: Partial<Record<CardTheme, Animal["id"]>> = {
  carnaval: "tucano-aniversario",
  pascoa: "coelho-obrigado",
  maes: "coelho-obrigado",
  namorados: "araras-amor",
  junina: "capivara-ano-novo",
  pais: "gato-cachorro-amizade",
  criancas: "tucano-aniversario",
};

/** The animal the site shows on a theme while there is no photo. */
export const themeAnimal = (theme: CardTheme): Animal =>
  ANIMAIS.find((animal) => animal.id === BORROWED[theme] || animal.file === theme)!;

/** What GET /api/animais answers: absolute URLs, ready for an agent. */
export const animalJson = ({ id, name, theme, file }: Animal, origin: string) => ({
  id,
  name,
  theme,
  image: `${origin}/exemplos/${file}.webp`,
  thumb: `${origin}/exemplos/${file}-160.webp`,
});
