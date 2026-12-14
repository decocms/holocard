import { describe, expect, test } from "bun:test";
import { azulejoColors } from "../src/core/azulejo";
import { renderCardDocument } from "../src/core/card";
import { themedManifest } from "../src/core/themes";
import { CARD_ACCENTS, cardManifestJsonSchema } from "../src/core/types";
import { createCard, reviseCard, updateCardManifest } from "../src/worker/cards";
import { createEnv, MANIFEST, PHOTO } from "./harness";

const card = themedManifest("natal", { message: "Que saudade!" });
const hosted = { photoUrl: "/photo.jpg", canonicalUrl: "https://holocard.test/a", productUrl: "https://holocard.test" };

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (one: string, other: string) => {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

test("words read well in every palette, whatever the color picked by hand", () => {
  const picked = ["#000000", "#ffffff", "#808080", "#ff0000", "#ffff00", "#00ff00", "#00ffff", "#0000ff", "#ff00ff"];
  const looks = [
    ...CARD_ACCENTS.filter((accent) => accent !== "custom").map((accent) => ({ accent, customColor: "#000000" })),
    ...picked.map((customColor) => ({ accent: "custom" as const, customColor })),
  ];
  for (const look of looks) {
    const { deep, mid, dark, pale, pop } = azulejoColors(look);
    for (const [ink, ground] of [["#ffffff", deep], ["#ffffff", mid], [dark, pale], [dark, pop], [pale, dark]] as const) {
      expect({ look, ink, ground, reads: contrast(ink, ground) >= 4.5 }).toMatchObject({ reads: true });
    }
  }
});

describe("the published page", () => {
  test("escapes every word and the picked color cannot leave its attribute", () => {
    const html = renderCardDocument(
      { ...card, title: "<b>oi</b>", message: '"><img src=x>', signature: "<i>Ju</i>", occasion: "<u>" },
      hosted,
    );
    for (const raw of ["<b>oi", "<img src=x", "<i>Ju", "<u>"]) expect(html).not.toContain(raw);
    expect(html).toContain("&lt;b&gt;oi&lt;/b&gt;");
  });

  test("the seal shows on the free card and leaves the paid one, with the finishes coming in", () => {
    const manifest = { ...card, finishes: ["snow" as const, "frame" as const] };
    const [free, paid] = [renderCardDocument(manifest, hosted), renderCardDocument(manifest, { ...hosted, paid: true })];
    expect(free).toContain('class="holo-chip"');
    expect(free).not.toContain("data-finishes=");
    expect(paid).not.toContain('class="holo-chip"');
    expect(paid).toContain('data-finishes="snow frame"');
  });

  test("without scripts the card is open and long words scroll", () => {
    const html = renderCardDocument(card, hosted);
    expect(html).toMatch(/<noscript><style>.*\.azu-copy\{overflow-y:auto\}.*<\/style><\/noscript>/);
    expect(html).toContain('<div class="holo-published-card">'); // inert content does not scroll
    expect(html).toContain('publishedCard?.setAttribute("inert", "")');
  });

  test("the motion button stays off the words and goes away after a no", async () => {
    const html = renderCardDocument(card, hosted);
    expect(html).toContain(".holo-motion-button{top:3%;right:3%;bottom:auto;");
    const script = html.slice(html.lastIndexOf("<script>") + 8, html.lastIndexOf("</script>"));
    const start = script.indexOf("  const enableOrientation = ");
    const body = script.slice(start, script.indexOf('  card.addEventListener("click"', start));
    const run = async (finePointer: boolean, answers: string[]) => {
      const shown = new Set<object>();
      const make = () => {
        const button = { addEventListener() {}, remove: () => shown.delete(button) };
        return button;
      };
      const ask = new Function(
        "finePointer, window, document, stage, reduceMotion",
        `const state = {}; let motionButton = null; const onOrientation = () => {}; const addEventListener = () => {};
        ${body}; return requestOrientation;`,
      )(
        finePointer,
        {
          DeviceOrientationEvent: {
            requestPermission: async () => {
              const answer = answers.shift();
              if (answer === "no gesture") throw new Error(answer);
              return answer;
            },
          },
        },
        { createElement: make },
        { appendChild: (button: object) => shown.add(button) },
        false,
      );
      const seen: number[] = [];
      while (answers.length) {
        await ask();
        seen.push(shown.size);
      }
      return seen;
    };
    expect(await run(false, ["denied"])).toEqual([0]);
    expect(await run(false, ["no gesture", "denied"])).toEqual([1, 0]);
    expect(await run(false, ["no gesture", "no gesture"])).toEqual([1, 0]);
    expect(await run(true, ["no gesture"])).toEqual([0]);
  });

  test("brings its own font and asks nothing of other sites", () => {
    const html = renderCardDocument(card, hosted);
    expect(html).toContain('<link rel="preload" href="https://holocard.test/fonts/anybody-latin.woff2" as="font"');
    expect(html).toContain("font-display:swap");
    const urls = [...html.matchAll(/url\("?(https?:[^")]+)/g)].map(([, url]) => url);
    expect(urls.every((url) => url?.startsWith("https://holocard.test/"))).toBe(true);
  });
});

test("the text model is never offered the new look", () => {
  expect(cardManifestJsonSchema.properties.template.enum).not.toContain("azulejo");
  expect(cardManifestJsonSchema.properties.accent.enum).not.toContain("caixinha");
});

describe("editing", () => {
  const input = { prompt: "Vó, te amo.", consent: true, photo: PHOTO, origin: "https://holocard.test" };

  test("rewriting with AI changes the words of a new card, not its look", async () => {
    const { env } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    const { manifest } = await reviseCard(env, {
      id: made.id,
      instruction: "mais curto",
      origin: input.origin,
      editToken: made.editToken,
    });
    expect(manifest.message).toBe(MANIFEST.message);
    expect(manifest).toMatchObject({ template: "azulejo", accent: "natal", photoPositionY: card.photoPositionY });
  });

  test("a card made before keeps its template when its words change", async () => {
    const { env } = createEnv();
    const made = await createCard(env, input);
    expect(made.manifest.template).toBe("aurora");
    const { manifest } = await updateCardManifest(env, {
      id: made.id,
      manifest: { ...made.manifest, title: "Outro título" },
      origin: input.origin,
      editToken: made.editToken,
    });
    expect(manifest).toEqual({ ...made.manifest, title: "Outro título" });
  });
});
