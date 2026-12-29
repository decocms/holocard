// Cards made before the azulejo template must not change by a single byte. The hashes were
// written by this same code at commit 6c87742, before the template existed, and moved once on
// purpose: the tilt fix (finger works with motion on, the neutral follows the phone) reaches every
// card's script when it is next published. The look did not change. Moved a second time on
// purpose: the phone photo shimmer and the sealed-envelope shimmer play 3 times and rest instead of
// looping forever (CPU while idle), and the photo shimmer waits for the envelope to open. Only
// animation iteration counts, fill and play state changed. Moved a third time on purpose: "Mandar no
// WhatsApp" shows only in the browser that made the card; everyone else gets "make your own" as
// the main button. Only the links under a hosted card changed.
import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { renderCardDocument, renderCardMarkup } from "../src/core/card";
import { CardManifestSchema, type CardManifest } from "../src/core/types";

// Literals on purpose: the lists in types.ts may grow, what was published may not change.
const TEMPLATES = ["aurora", "confetti", "keepsake"] as const;
const ACCENTS = ["rose", "aqua", "sun", "violet", "mint", "natal", "custom"] as const;
const FRAMES = ["silver", "gold", "prism", "ink", "copper", "pearl"] as const;
const PATTERNS = ["none", "rays", "grid", "sparkles", "waves", "stars"] as const;

const base: CardManifest = {
  version: 1,
  locale: "pt-BR",
  template: "aurora",
  accent: "rose",
  customColor: "#1d7a46",
  frame: "silver",
  pattern: "none",
  title: 'Vó, "te amo" <3',
  message: "Até dia 24!\nA gente leva a rabanada & as histórias 🎄",
  signature: "Com carinho, Ju",
  occasion: "É Natal",
  photoHeight: 61,
  photoPositionX: 20,
  photoPositionY: 80,
};

const hosted = {
  photoUrl: "https://holocard.test/media/1/photo",
  socialImageUrl: "https://holocard.test/media/1/social?v=1",
  canonicalUrl: "https://holocard.test/vo-12345678",
  productUrl: "https://holocard.test",
  actions: { createUrl: "https://holocard.test/?de=cartao", reportUrl: "https://holocard.test/denunciar/1" },
};

/** Every look, free and paid, hosted and exported. */
function render(template: (typeof TEMPLATES)[number]): string {
  const hash = createHash("sha256");
  for (const accent of ACCENTS)
    for (const frame of FRAMES)
      for (const pattern of PATTERNS) {
        const manifest = { ...base, template, accent, frame, pattern };
        hash.update(renderCardDocument(manifest, hosted));
        hash.update(renderCardDocument({ ...manifest, finishes: ["snow", "frame"] }, { ...hosted, paid: true }));
        hash.update(renderCardDocument({ ...manifest, signature: "" }, { photoUrl: "data:image/jpeg;base64,AA" }));
        hash.update(renderCardMarkup(manifest, hosted.photoUrl));
      }
  return hash.digest("hex");
}

test("cards of the first three templates render byte for byte as they were published", () => {
  expect(Object.fromEntries(TEMPLATES.map((template) => [template, render(template)]))).toEqual(GOLDEN.templates);
});

test("a caixinha made before the azulejo template renders byte for byte as it was published", () => {
  const manifest = CardManifestSchema.parse({
    ...base,
    accent: "sun",
    customColor: "#e72e83",
    frame: "gold",
    pattern: "sparkles",
    occasion: "Caixinha · Portaria",
    title: "Cida",
    signature: "",
    pix: { key: "52998224725", name: "Maria Aparecida da Silva" },
  });
  const html = renderCardDocument(manifest, hosted);
  expect(createHash("sha256").update(html).digest("hex")).toBe(GOLDEN.caixinha);
});

test("a manifest from before a field existed still reads with the old look", () => {
  const { title, message, occasion } = base;
  expect(CardManifestSchema.parse({ title, message, occasion })).toMatchObject({
    template: "aurora",
    accent: "rose",
    frame: "silver",
    pattern: "none",
    photoHeight: 56,
  });
});

const GOLDEN = {
  templates: {
    aurora: "68fd49224478a461f68c7c7d4a3b1a8d829e69d4acd493b7bd5cac64a38105a8",
    confetti: "d7ba6b631a6132da6ba2c08a220f1787900c977f7226373bfd888f4fdfbcd619",
    keepsake: "5d4aa77c30bac2a2b4fb9c1aa279b8a1386f5b6cca9a312e1c4a336227b7e9f0",
  },
  caixinha: "f7bc336b02dde8c67109e96ce04f57cd9d78df652d56aa29e64a7f5bebcf6c88",
};
