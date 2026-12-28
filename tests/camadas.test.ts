// The photo of an azulejo card drawn as layers: scenery, the person cut out, ornaments in front.
import { describe, expect, test } from "bun:test";
import { renderCardDocument, renderCardMarkup } from "../src/core/card";
import { themedManifest } from "../src/core/themes";
import { PhotoLayersSchema } from "../src/core/types";
import { createCard, deleteCard, setPhotoLayers, updateCardManifest } from "../src/worker/cards";
import { createEnv, PHOTO } from "./harness";

const card = themedManifest("ano-novo", { message: "Feliz ano novo!" });
const hosted = { photoUrl: "https://holocard.test/media/c1/photo", productUrl: "https://holocard.test" };
const layout = PhotoLayersSchema.parse({
  v: "abc",
  y: 40,
  layers: [
    { src: "back.jpg", foil: "back-foil.png", box: [-5, -8, 110, 117.3], depth: 0.3 },
    { src: "photo", mask: "mask.png", foil: "self", box: [-20, -21, 130, 104], depth: 0.6 },
    { src: "front.png", foil: "front-foil.png", box: [-5, 6, 110, 117.3], depth: 1 },
  ],
});
const photoLayers = { layout, dir: "https://holocard.test/media/c1/layers/" };

describe("the renderer", () => {
  test("a card without layers has none of their markup or styles", () => {
    const html = renderCardDocument(card, hosted);
    expect(html).not.toContain("azu-layer");
  });

  test("draws the layers back to front over the flat photo, which stays for the fit and the fallback", () => {
    const html = renderCardDocument(card, { ...hosted, photoLayers });
    const photo = html.slice(html.indexOf('<span class="azu-photo">'), html.indexOf('<span class="azu-right'));
    expect(photo.indexOf('class="holo-photo"')).toBeLessThan(photo.indexOf('class="azu-layers"'));
    expect(photo.match(/class="holo-photo"/g)).toHaveLength(1); // the fit reads this one
    expect(photo).toContain('class="azu-layers" aria-hidden="true" style="--ly:0.4"');
    const sources = [...photo.matchAll(/<span class="azu-layer[ "][^>]*><img src="([^"]+)"/g)].map((match) => match[1]);
    expect(sources).toEqual([
      "https://holocard.test/media/c1/layers/back.jpg?v=abc",
      hosted.photoUrl,
      "https://holocard.test/media/c1/layers/front.png?v=abc",
    ]);
    expect(photo).toContain("left:-20%;top:-21%;width:130%;height:104%;--d:0.6");
    // The cut: a mask on the layer, and the same file loaded as an image so a failure is seen.
    expect(photo).toContain('class="azu-layer is-cut"');
    expect(photo).toContain("--mask:url(&quot;https://holocard.test/media/c1/layers/mask.png?v=abc&quot;)");
    expect(photo).toContain('<img src="https://holocard.test/media/c1/layers/mask.png?v=abc" alt="" hidden');
    // Every file the layers need takes them all away if it fails.
    expect(photo.match(/onerror="this\.closest\('\.azu-layers'\)\?\.remove\(\)"/g)).toHaveLength(4);
    // Each layer its own foil; the cut one shines softly, inside its own cut.
    expect(photo.match(/class="azu-layer-foil"/g)).toHaveLength(3);
    expect(photo).toContain('class="azu-layer-foil" data-self style="--foil:url(&quot;https://holocard.test/media/c1/layers/mask.png?v=abc&quot;)"');
    expect(photo).toContain("--foil:url(&quot;https://holocard.test/media/c1/layers/front-foil.png?v=abc&quot;)");
  });

  test("the layers move with the tilt, and not at all for who asked for less motion", () => {
    const html = renderCardDocument(card, { ...hosted, photoLayers });
    expect(html).toContain(".azu-layer{position:absolute;isolation:isolate;translate:calc((50% - var(--mx))*var(--d)*.09)");
    expect(html).toContain("@media (prefers-reduced-motion:reduce){.azu-layer{translate:none}}");
    expect(html).toContain("@media (prefers-reduced-motion:no-preference){.azu-layer-foil{animation:azu-drift");
  });

  test("the WhatsApp preview stays a flat picture", () => {
    const html = renderCardDocument(card, { ...hosted, socialImageUrl: "https://holocard.test/media/c1/social", photoLayers });
    expect(html).toContain('<meta property="og:image" content="https://holocard.test/media/c1/social" />');
  });

  test("file names and the photo URL cannot leave their attribute", () => {
    expect(() => PhotoLayersSchema.parse({ layers: [{ src: 'a.png"><script>', box: [0, 0, 1, 1], depth: 0 }] })).toThrow();
    const html = renderCardMarkup(card, 'x"><b>', "/", false, photoLayers);
    expect(html).not.toContain('"><b>');
  });

  test("a back of its own takes every holocard mark off the card", () => {
    const own = { ...photoLayers, layout: PhotoLayersSchema.parse({ ...layout, back: "verso.webp" }) };
    const markup = renderCardMarkup(card, hosted.photoUrl, "/", false, own);
    expect(markup).toContain('class="azu-back-art" src="https://holocard.test/media/c1/layers/verso.webp?v=abc"');
    expect(markup).not.toContain("holo-chip");
    expect(markup).not.toContain("holocard ✦");
    expect(renderCardMarkup(card, hosted.photoUrl, "/", false, photoLayers)).toContain("holocard ✦");
    expect(renderCardDocument(card, { ...hosted, photoLayers: own })).toContain(`<title>${card.title}</title>`);
  });

  test("the older templates ignore layers", () => {
    const aurora = { ...card, template: "aurora" as const };
    expect(renderCardMarkup(aurora, hosted.photoUrl, "/", false, photoLayers)).toBe(renderCardMarkup(aurora, hosted.photoUrl));
  });
});

describe("the owner attaches layers", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
  const JPEG = new Uint8Array(PHOTO);
  const input = { prompt: "Feliz ano novo", consent: true, photo: PHOTO, origin: "https://holocard.test" };
  const files = { "back.jpg": JPEG, "back-foil.png": PNG, "mask.png": PNG, "front.png": PNG, "front-foil.png": PNG };

  test("files and layout land beside the card, the page draws them, and deleting the card takes them", async () => {
    const { env, objects } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    const saved = await setPhotoLayers(env, { id: made.id, layout, files, origin: input.origin });
    expect(saved.photoLayers?.v).not.toBe("abc"); // the server stamps the version
    const page = String(objects.get(`cards/${made.id}/index.html`));
    expect(page).toContain(`https://holocard.test/media/${made.id}/layers/front.png?v=${saved.photoLayers?.v}`);
    expect(page).toContain(`<meta property="og:image" content="https://holocard.test/media/${made.id}/photo" />`);

    const { default: worker } = await import("../src/worker/index");
    const served = await worker.fetch(
      new Request(`https://holocard.test/media/${made.id}/layers/front.png`),
      env,
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );
    expect(served.status).toBe(200);
    const layoutFile = await worker.fetch(
      new Request(`https://holocard.test/media/${made.id}/layers/layout.json`),
      env,
      { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext,
    );
    expect(layoutFile.status).toBe(404);

    await deleteCard(env, { id: made.id, origin: input.origin, ownerOverride: true });
    expect([...objects.keys()].filter((key) => key.includes(made.id))).toEqual([]);
  });

  test("a layout naming a file that is not there, a file that is not an image, or a card that is not azulejo is refused", async () => {
    const { env } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    const { "front.png": _, ...withoutFront } = files;
    await expect(setPhotoLayers(env, { id: made.id, layout, files: withoutFront, origin: input.origin })).rejects.toThrow(
      "Faltam arquivos: front.png",
    );
    await expect(
      setPhotoLayers(env, { id: made.id, layout, files: { ...files, "front.png": new Uint8Array([60, 115]) }, origin: input.origin }),
    ).rejects.toThrow("Arquivo inválido: front.png");
    const wav = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]);
    await expect(
      setPhotoLayers(env, { id: made.id, layout, files: { ...files, "front.png": wav }, origin: input.origin }),
    ).rejects.toThrow("Arquivo inválido: front.png");
    const aurora = await createCard(env, { ...input, manifest: { ...card, template: "aurora" } });
    await expect(setPhotoLayers(env, { id: aurora.id, layout, files, origin: input.origin })).rejects.toThrow("azulejo");
  });

  test("only the owner writes past the public limit", async () => {
    const { env } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    const edit = { id: made.id, manifest: { ...card, message: "a".repeat(411) }, origin: input.origin };
    await expect(updateCardManifest(env, { ...edit, editToken: made.editToken })).rejects.toThrow("até 320");
    expect((await updateCardManifest(env, { ...edit, ownerOverride: true })).manifest.message).toHaveLength(411);
  });

  test("a back that was never uploaded is refused", async () => {
    const { env } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    await expect(
      setPhotoLayers(env, { id: made.id, layout: { ...layout, back: "verso.webp" }, files, origin: input.origin }),
    ).rejects.toThrow("Faltam arquivos: verso.webp");
  });

  test("a null layout takes the layers off and the page is flat again", async () => {
    const { env, objects } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    await setPhotoLayers(env, { id: made.id, layout, files, origin: input.origin });
    await setPhotoLayers(env, { id: made.id, layout: null, files: {}, origin: input.origin });
    expect([...objects.keys()].filter((key) => key.includes("/layers/"))).toEqual([]);
    expect(String(objects.get(`cards/${made.id}/index.html`))).not.toContain("azu-layer");
  });

  test("an R2 error reading the layout publishes the flat photo instead of failing", async () => {
    const { env, objects } = createEnv();
    const made = await createCard(env, { ...input, manifest: card });
    await setPhotoLayers(env, { id: made.id, layout, files, origin: input.origin });
    const get = env.CARDS.get.bind(env.CARDS);
    env.CARDS.get = (async (key: string) => {
      if (key.endsWith("layout.json")) throw new Error("R2 down");
      return get(key);
    }) as typeof env.CARDS.get;
    await setPhotoLayers(env, { id: made.id, layout, files: {}, origin: input.origin });
    expect(String(objects.get(`cards/${made.id}/index.html`))).not.toContain("azu-layer");
  });
});
