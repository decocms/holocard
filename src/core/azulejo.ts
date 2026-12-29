// The azulejo template: a card of 5 by 7 square tiles. The photo takes a block of them, the
// words another, and the rest is a small family of shapes per theme, some cut out of foil.
// Nothing here touches the older templates, whose pages are already out there.
import type { CardManifest } from "./types";

type Accent = CardManifest["accent"];

export interface Palette {
  /** Page color. White text reads at 7:1 or more on it. */
  deep: string;
  /** Tiles on the page, one step lighter than it. */
  mid: string;
  /** Ground of the card, darker than the page so that the card has an edge. */
  dark: string;
  hot: string;
  pale: string;
  /** The one button. */
  pop: string;
}

type Oklch = [lightness: number, chroma: number, hue: number];

function hex([lightness, chroma, hue]: Oklch): string {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => {
    const linear = Math.min(1, Math.max(0, value));
    const channel = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
    return Math.round(channel * 255).toString(16).padStart(2, "0");
  });
  return `#${channels.join("")}`;
}

function hueAndChroma(color: string): { chroma: number; hue: number } {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { chroma: Math.hypot(x, y), hue: (Math.atan2(y, x) * 180) / Math.PI };
}

const palette = (deep: Oklch, midChroma: number, hot: Oklch, pale: Oklch, pop: Oklch): Palette => ({
  deep: hex(deep),
  mid: hex([deep[0] + 0.065, midChroma, deep[2]]),
  dark: hex([deep[0] - 0.075, deep[1] * 0.9, deep[2]]),
  hot: hex(hot),
  pale: hex(pale),
  pop: hex(pop),
});

const FAMILIES: Record<Exclude<Accent, "custom">, { colors: Palette; shapes: Shape[] }> = {
  natal: {
    colors: palette([0.32, 0.075, 162], 0.085, [0.66, 0.2, 32], [0.89, 0.065, 25], [0.88, 0.15, 95]),
    shapes: ["tree", "star", "ball", "bell"],
  },
  sun: {
    colors: palette([0.29, 0.13, 268], 0.15, [0.84, 0.16, 88], [0.87, 0.065, 265], [0.88, 0.15, 95]),
    shapes: ["ring", "ray", "quarter", "ring"],
  },
  violet: {
    colors: palette([0.36, 0.15, 318], 0.17, [0.75, 0.17, 58], [0.9, 0.07, 330], [0.85, 0.15, 75]),
    shapes: ["flag", "half", "triangle", "flag"],
  },
  rose: {
    colors: palette([0.37, 0.14, 18], 0.165, [0.76, 0.14, 355], [0.91, 0.05, 355], [0.86, 0.09, 355]),
    shapes: ["heart", "leaf", "quarter", "heart"],
  },
  mint: {
    colors: palette([0.35, 0.075, 125], 0.09, [0.8, 0.17, 70], [0.93, 0.1, 108], [0.86, 0.16, 85]),
    shapes: ["sprout", "leaf", "leaf", "sprout"],
  },
  aqua: {
    colors: palette([0.35, 0.09, 235], 0.105, [0.76, 0.16, 45], [0.9, 0.07, 210], [0.86, 0.13, 85]),
    shapes: ["link", "link", "ball", "link"],
  },
  caixinha: {
    colors: palette([0.35, 0.08, 48], 0.095, [0.78, 0.16, 68], [0.93, 0.055, 85], [0.87, 0.16, 90]),
    shapes: ["box", "coin", "bow", "box"],
  },
  carnaval: {
    colors: palette([0.33, 0.14, 345], 0.16, [0.86, 0.17, 110], [0.9, 0.07, 200], [0.88, 0.15, 95]),
    shapes: ["mask", "diamond", "star", "diamond"],
  },
  pascoa: {
    colors: palette([0.3, 0.05, 35], 0.065, [0.82, 0.11, 155], [0.92, 0.05, 350], [0.88, 0.13, 95]),
    shapes: ["egg", "flower", "egg", "leaf"],
  },
  maes: {
    colors: palette([0.34, 0.08, 185], 0.095, [0.78, 0.13, 0], [0.93, 0.045, 350], [0.87, 0.1, 355]),
    shapes: ["flower", "heart", "leaf", "flower"],
  },
  namorados: {
    colors: palette([0.31, 0.12, 8], 0.14, [0.66, 0.22, 25], [0.92, 0.04, 20], [0.87, 0.1, 10]),
    shapes: ["heart", "ring", "heart", "star"],
  },
  junina: {
    colors: palette([0.31, 0.06, 85], 0.075, [0.68, 0.19, 38], [0.92, 0.07, 95], [0.88, 0.15, 95]),
    shapes: ["flag", "flame", "flag", "triangle"],
  },
  pais: {
    colors: palette([0.3, 0.05, 245], 0.065, [0.79, 0.14, 65], [0.92, 0.03, 245], [0.86, 0.14, 80]),
    shapes: ["tie", "star", "quarter", "tie"],
  },
  criancas: {
    colors: palette([0.32, 0.12, 290], 0.14, [0.84, 0.17, 90], [0.9, 0.07, 200], [0.87, 0.15, 95]),
    shapes: ["kite", "ball", "star", "kite"],
  },
};

/** A color picked by the person keeps its hue; the rest is set so that the words read well. */
function customColors(color: string): Palette {
  const { chroma, hue } = hueAndChroma(color);
  const gray = chroma < 0.03;
  return palette(
    [0.34, Math.min(chroma, 0.13), hue],
    Math.min(chroma * 1.15, 0.15),
    [0.79, 0.15, gray ? 88 : hue + 150],
    [0.92, gray ? 0.01 : 0.055, hue],
    [0.87, 0.15, 90],
  );
}

type Look = Pick<CardManifest, "accent" | "customColor">;

export function azulejoColors({ accent, customColor }: Look): Palette {
  return accent === "custom" ? customColors(customColor) : FAMILIES[accent].colors;
}

// One tile is 100 by 100. A shape that has a right way up is never turned.
const SHAPES = {
  tree: { upright: true, d: "M50 8L88 50H66L92 92H8L34 50H12Z" },
  star: { upright: true, d: "M50 0C54 34 66 46 100 50C66 54 54 66 50 100C46 66 34 54 0 50C34 46 46 34 50 0Z" },
  ball: { upright: true, d: "M50 12A38 38 0 1 1 49.9 12Z" },
  bell: { upright: true, d: "M14 78C26 66 22 14 50 14S74 66 86 78ZM38 84H62A12 12 0 0 1 38 84Z" },
  quarter: { upright: false, d: "M0 0H100A100 100 0 0 1 0 100Z" },
  ring: { upright: false, d: "M0 0H100A100 100 0 0 1 0 100V66A66 66 0 0 0 66 0H34A34 34 0 0 1 0 34Z" },
  ray: { upright: false, d: "M0 0L100 12V40ZM0 0L100 72V100ZM0 0L40 100H12Z" },
  flag: { upright: true, d: "M16 0H84V92L50 60L16 92Z" },
  half: { upright: false, d: "M0 50A50 50 0 0 1 100 50ZM50 62A15 15 0 1 1 49.9 62Z" },
  triangle: { upright: false, d: "M0 0H100L0 100Z" },
  heart: { upright: true, d: "M50 92L11 52A27 27 0 0 1 50 16A27 27 0 0 1 89 52Z" },
  leaf: { upright: false, d: "M0 0H50A50 50 0 0 1 100 50V100H50A50 50 0 0 1 0 50Z" },
  sprout: { upright: true, d: "M50 100V50A50 50 0 0 0 0 0V50A50 50 0 0 0 50 100ZM50 100A50 50 0 0 0 100 50V0A50 50 0 0 0 50 50Z" },
  link: { upright: false, d: "M33 0H67A67 67 0 0 1 0 67V33A33 33 0 0 0 33 0ZM100 33V67A33 33 0 0 0 67 100H33A67 67 0 0 1 100 33Z" },
  box: { upright: true, d: "M8 22H92V42H8ZM14 48H44V92H14ZM56 48H86V92H56Z" },
  coin: { upright: true, d: "M50 8A42 42 0 1 1 49.9 8ZM44 28V72H56V28Z" },
  bow: { upright: false, d: "M0 14L50 50L0 86ZM100 14V86L50 50Z" },
  mask: { upright: true, d: "M4 30C30 22 40 34 50 40C60 34 70 22 96 30C98 62 80 74 62 66C56 62 54 56 50 56C46 56 44 62 38 66C20 74 2 62 4 30ZM16 46A10 7 0 1 0 36 46A10 7 0 1 0 16 46ZM64 46A10 7 0 1 0 84 46A10 7 0 1 0 64 46Z" },
  diamond: { upright: true, d: "M50 0L100 50L50 100L0 50Z" },
  egg: { upright: true, d: "M50 6C72 6 86 42 86 62A36 32 0 0 1 14 62C14 42 28 6 50 6Z" },
  flower: { upright: false, d: "M50 2A18 18 0 1 1 49.9 2ZM80 32A18 18 0 1 1 79.9 32ZM50 62A18 18 0 1 1 49.9 62ZM20 32A18 18 0 1 1 19.9 32ZM50 40A10 10 0 1 1 49.9 40Z" },
  flame: { upright: true, d: "M50 2C70 30 86 46 86 66A36 32 0 0 1 14 66C14 46 30 30 50 2ZM50 56C58 66 62 72 62 80A12 12 0 0 1 38 80C38 72 42 66 50 56Z" },
  tie: { upright: true, d: "M36 4H64L57 20H43ZM43 24H57L70 78L50 96L30 78Z" },
  kite: { upright: true, d: "M50 2L82 40L50 80L18 40ZM48 80H52V100H48Z" },
} as const;

type Shape = keyof typeof SHAPES;

/** Ground and shape. "foil" is a hole: the foil lies under the drawing. */
type Paint = [ground: keyof Palette | "foil", shape: keyof Palette | "foil"];
type Tile = { shape: Shape; turn: number; paint: Paint; x: number; y: number };

// A little over the edge on every side, so that no seam shows between neighbors.
const SQUARE = "M-.5-.5H100.5V100.5H-.5Z";

function drawTiles(tiles: Tile[], columns: number, rows: number, colors: Palette): string {
  const body = tiles.map(({ shape, turn, paint: [ground, ink], x, y }) => {
    const { upright, d } = SHAPES[shape];
    const spin = upright || turn % 4 === 0 ? "" : ` rotate(${(turn % 4) * 90} 50 50)`;
    const at = ` transform="translate(${x * 100} ${y * 100})${spin}"`;
    if (ink === "foil") return `<path fill="${colors[ground as keyof Palette]}"${at} d="${SQUARE}${d}"/>`;
    const under = ground === "foil" ? "" : `<path fill="${colors[ground]}"${at} d="${SQUARE}"/>`;
    return `${under}<path fill="${colors[ink]}"${at} d="${d}"/>`;
  });
  const [width, height] = [columns * 100, rows * 100];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" fill-rule="evenodd">${body.join("")}</svg>`;
}

const shapesOf = ({ accent }: Look): Shape[] =>
  accent === "custom" ? ["quarter", "star", "ball", "leaf"] : FAMILIES[accent].shapes;

const FOIL_SHAPE: Paint = ["dark", "foil"];
const FOIL_GROUND: Paint = ["foil", "dark"];
const QUIET: Paint[] = [["deep", "mid"], ["mid", "deep"], ["deep", "mid"]];
const LOUD: Paint[] = [["dark", "hot"], FOIL_SHAPE, ["hot", "pale"], ["deep", "hot"], FOIL_GROUND, ["pale", "dark"]];

/** The same tiles every time for the same look: no randomness in what is published. */
function field(look: Look, columns: number, rows: number, paints: Paint[], colors = azulejoColors(look)): string {
  const shapes = shapesOf(look);
  let seed = 7;
  const pick = (count: number) => {
    seed = (seed * 73 + 41) % 997;
    return Math.floor((seed / 997) * count);
  };
  const tiles = Array.from({ length: columns * rows }, (_, index): Tile => ({
    shape: shapes[pick(shapes.length)]!,
    turn: pick(4),
    paint: paints[pick(paints.length)]!,
    x: index % columns,
    y: Math.floor(index / columns),
  }));
  return drawTiles(tiles, columns, rows, colors);
}

/** Tone on tone, to repeat behind everything else. */
const azulejoWall = (look: Look): string => field(look, 6, 6, QUIET);

/** A brand's page (brands.ts): the same wall of the theme's shapes, in the brand's two tones. */
export const brandWall = (look: Look, deep: string, mid: string): string =>
  cssUrl(field(look, 6, 6, QUIET, { ...azulejoColors(look), deep, mid }));

/** All the colors of the theme, with holes for the foil: the closed card and the back. */
const azulejoCover = (look: Look): string => field(look, 5, 7, LOUD);

const cssUrl = (svg: string): string =>
  `url("data:image/svg+xml,${svg.replaceAll('"', "'").replace(/[%#<>]/g, encodeURIComponent)}")`;

/** The ground of the preview image, under the photo and the words. */
export const azulejoField = (look: Look): string => field(look, 10, 5, LOUD);

// Beside the photo, from the top. Shows as many as the photo has rows.
const LEFT: Array<[family: number, turn: number, paint: Paint]> = [
  [0, 0, FOIL_SHAPE],
  [1, 1, ["dark", "hot"]],
  [2, 2, FOIL_GROUND],
  [3, 1, ["hot", "pale"]],
  [0, 3, FOIL_SHAPE],
];
// Beside the words, from the bottom. The last one is the seal on a free card.
const RIGHT: typeof LEFT = [
  [3, 0, FOIL_SHAPE],
  [1, 3, ["hot", "pale"]],
  [0, 2, FOIL_SHAPE],
  [2, 0, ["pale", "dark"]],
];
const SEAL_STAR = "M50 8C52.6 29 61 37.4 82 40C61 42.6 52.6 51 50 72C47.4 51 39 42.6 18 40C39 37.4 47.4 29 50 8Z";

/** The two strips of tiles. `sealed` leaves the last one for the holocard mark. */
export function azulejoStrips(look: Look, sealed: boolean): { left: string; right: string } {
  const shapes = shapesOf(look);
  const colors = azulejoColors(look);
  const strip = (tiles: typeof LEFT, rows: number) =>
    drawTiles(
      tiles.map(([family, turn, paint], y) => ({ shape: shapes[family]!, turn, paint, x: 0, y })),
      1,
      rows,
      colors,
    );
  const right = strip(sealed ? RIGHT.slice(0, 3) : RIGHT, 4);
  const seal = `<path transform="translate(0 300)" fill="${colors.dark}" d="${SQUARE}${SEAL_STAR}"/></svg>`;
  return { left: strip(LEFT, 5), right: sealed ? right.replace("</svg>", seal) : right };
}

/**
 * The card snaps the height of the photo to whole tiles: 3, 4 or 5 of the 7 rows. Until the
 * person picks one, a wide photo gets 3, so that fewer people are cut at its ends.
 */
export const photoRows = ({ photoHeight }: Pick<CardManifest, "photoHeight">): number =>
  photoHeight < 50 ? 3 : photoHeight > 62 ? 5 : 4;

/** For the script that fits the card, which is who sees the size of the photo. */
export const askedRows = (manifest: Pick<CardManifest, "photoHeight">): number | "auto" =>
  manifest.photoHeight === 56 ? "auto" : photoRows(manifest);

/** The job on a caixinha or a cartão profissional says who it is. On the other cards the title says it all. */
export const showsOccasion = ({ accent, pix, links }: Pick<CardManifest, "accent" | "pix" | "links">): boolean =>
  accent === "caixinha" || pix !== undefined || links !== undefined;

/** For the page of the card: the patterns, as CSS backgrounds. */
export const azulejoPatterns = (look: Look): Record<`--${string}`, string> => ({
  "--wall": cssUrl(azulejoWall(look)),
  "--cover": cssUrl(azulejoCover(look)),
});

/** For a style attribute: the colors everything else in this file is painted with. */
export function azulejoVars(look: Look): Record<`--${string}`, string> {
  const { deep, mid, dark, hot, pale, pop } = azulejoColors(look);
  return { "--deep": deep, "--mid": mid, "--dark": dark, "--hot": hot, "--pale": pale, "--pop": pop };
}

const SUBSETS = [
  ["latin-ext", "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+20A0-20AB,U+20AD-20C0"],
  ["latin", "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"],
] as const;

/** Where the latin file is, for a preload. The other one only loads when a name needs it. */
export const FONT_PATH = "/fonts/anybody-latin.woff2";

/**
 * Anybody, with its weight and width axes (SIL OFL, files from fontsource 5.3.1, license in
 * public/fonts). The fallback has the same width, so the page does not move when it arrives.
 */
export const fontFaces = (origin = "", latin = `${origin}${FONT_PATH}`): string =>
  SUBSETS.map(
    ([name, range]) =>
      `@font-face{font-family:Anybody;font-weight:100 900;font-stretch:50% 150%;font-display:swap;src:url("${name === "latin" ? latin : `${origin}/fonts/anybody-${name}.woff2`}") format("woff2");unicode-range:${range}}`,
  ).join("\n") +
  `\n@font-face{font-family:"Anybody Fallback";src:local("Arial"),local("Roboto"),local("Liberation Sans");size-adjust:104%;ascent-override:92%;descent-override:24%;line-gap-override:0%}`;

export const FONT_STACK = `Anybody,"Anybody Fallback",system-ui,sans-serif`;

/**
 * The inside of the card is always laid out at 500 by 700 and then scaled as one picture, so
 * the lines break at the same words on every screen, in the preview and in the opened card.
 */
export const AZULEJO_STYLES = String.raw`
@property --drift{syntax:"<percentage>";inherits:false;initial-value:0%}
.holo-stage--azulejo{container-type:inline-size;font-family:${FONT_STACK}}
.holo-card[data-template="azulejo"]{--scale:var(--s,tan(atan2(100cqw,500px)));--frame-width:0px;border-radius:calc(var(--s,1)*12px)}
.holo-card[data-template="azulejo"] .holo-flipper{border-radius:inherit;background:var(--dark);box-shadow:0 34px 54px -18px oklch(0 0 0/.55),0 8px 20px -8px oklch(0 0 0/.4)}
.holo-card[data-template="azulejo"] .holo-face{border-radius:inherit;clip-path:inset(0 round calc(var(--s,1)*12px));box-shadow:none}
.holo-stage--azulejo .holo-face--back,.holo-flip-toggle:checked + .holo-card[data-template="azulejo"] .holo-face--front{visibility:hidden}
.holo-flip-toggle:checked + .holo-card[data-template="azulejo"] .holo-face--back{visibility:visible}
.holo-stage--azulejo .holo-face{transition:visibility 0s .16s}
.azu{position:absolute;top:0;left:0;display:block;width:500px;height:700px;overflow:hidden;background:var(--dark);color:var(--dark);font-size:21.75px;font-weight:500;line-height:1.28;transform:scale(var(--scale));transform-origin:0 0;-webkit-text-size-adjust:none;text-size-adjust:none}
.azu svg{position:absolute;left:0;display:block}
.azu-left,.azu-right{position:absolute;width:100px;overflow:hidden}
.azu-left{top:0;left:0;height:calc(var(--rows,4)*100px)}
.azu-right{right:0;bottom:0;height:calc((7 - var(--rows,4))*100px)}
.azu-right svg{bottom:0}
.azu-photo{position:absolute;top:0;left:100px;width:400px;height:calc(var(--rows,4)*100px);overflow:hidden;background:var(--mid)}
.azu-photo.is-photo-editable{cursor:grab;touch-action:none}
.azu-photo.is-photo-editable:active{cursor:grabbing}
.azu-photo::after{position:absolute;inset:0;background:linear-gradient(112deg,transparent 38%,oklch(1 0 0/.42) 49%,oklch(.9 .12 200/.2) 54%,transparent 64%) calc(100% - var(--posx)) 0/320% 100%;content:"";opacity:var(--active);pointer-events:none}
.azu-copy{position:absolute;bottom:0;left:0;z-index:4;display:flex;flex-direction:column;box-sizing:border-box;width:400px;height:calc((7 - var(--rows,4))*100px);padding:24px 24px 21px 25px;overflow:hidden;background:var(--pale)}
.azu-copy[data-over]{overflow-y:auto;overscroll-behavior:contain}
.azu-copy>*{flex:none}
.azu-occasion{padding-bottom:9px;font-size:17px;font-weight:750;line-height:1.15;overflow-wrap:anywhere}
.azu-title{font-size:calc(65px*var(--t,1));font-weight:880;letter-spacing:-.05em;line-height:.9;overflow-wrap:anywhere}
.azu-title,.azu-title *,.azu-copy,.azu-copy>*,.azu-photo,.azu-front,.azu-front>*{transition:none!important}
.azu-line{display:block;width:max-content;white-space:nowrap}
.azu-message{margin-top:auto;padding-top:13px;font-size:calc(21.75px*var(--m,1));overflow-wrap:anywhere;white-space:pre-wrap}
.azu-signature{padding-top:6px;font-size:calc(21.75px*var(--m,1));font-weight:800;line-height:1.2;overflow-wrap:anywhere}
.azu-copy [contenteditable="true"]{outline:none;cursor:text;transition:background 150ms ease}
.azu-copy [contenteditable="true"]:hover{background:oklch(1 0 0/.5)}
.azu-copy [contenteditable="true"]:focus{background:white;outline:3px solid var(--dark);outline-offset:1px}
.azu-copy [contenteditable="true"]:empty::before{content:attr(data-placeholder);opacity:.75}
.azu .holo-chip{top:auto;right:0;bottom:0;z-index:5;display:flex;align-items:flex-end;justify-content:center;box-sizing:border-box;width:100px;height:100px;min-height:0;padding:0 0 9px;border:0;border-radius:0;background:none;box-shadow:none;color:var(--pale);font-size:17px;font-stretch:88%;font-weight:750;letter-spacing:-.03em;line-height:1;backdrop-filter:none}
.azu .holo-chip:focus-visible{outline:4px solid var(--pale);outline-offset:-6px}
.azu .holo-snow{z-index:2}
.azu-glare{position:absolute;inset:0;z-index:6;background:radial-gradient(circle at var(--mx) var(--my),oklch(1 0 0/.5),transparent 46%);mix-blend-mode:soft-light;opacity:var(--active);pointer-events:none}
.holo-card[data-finishes~="frame"] .azu-foil>.azu{transform:translate(calc(var(--scale)*15px),calc(var(--scale)*21px)) scale(calc(var(--scale)*.94));border-radius:6px}
.azu-foil{--x:calc(var(--posx) + var(--drift));background:linear-gradient(112deg,transparent 41%,oklch(1 0 0/.95) 50%,transparent 59%) calc(100% - var(--x)) 0/330% 100%,repeating-linear-gradient(115deg,oklch(.5 .12 290/.22) 0 9px,transparent 26px 48px,oklch(1 0 0/.5) 60px,transparent 72px 92px,oklch(.5 .12 290/.22) 101px) calc(var(--x)*-1) 0/202px 100%,repeating-linear-gradient(162deg,oklch(.8 .19 350) 0,oklch(.86 .16 50) 45px,oklch(.93 .17 102) 90px,oklch(.87 .19 150) 135px,oklch(.84 .14 205) 180px,oklch(.73 .17 280) 230px,oklch(.75 .21 325) 280px,oklch(.8 .19 350) 320px) 0 var(--x)/100% 1100px,oklch(.9 .05 100)}
.azu-foil::before{position:absolute;inset:0;background:radial-gradient(circle,white 0 1.3px,transparent 2.1px) 0 0/19px 23px,radial-gradient(circle,white 0 1.8px,transparent 2.6px) 9px 13px/31px 29px;content:"";mask:linear-gradient(70deg,transparent 20%,#000 40% 60%,transparent 80%) var(--x) 0/260% 100%;-webkit-mask:linear-gradient(70deg,transparent 20%,#000 40% 60%,transparent 80%) var(--x) 0/260% 100%}
.azu-cover{position:absolute;inset:0;background:var(--cover)}
.azu-back-mark{position:absolute;top:300px;left:0;display:grid;place-items:center;width:500px;height:100px;background:var(--dark);color:var(--pale);font-size:64px;font-weight:850;letter-spacing:-.05em;line-height:1}
.azu-back-mark.is-paid{left:200px;width:100px}
.azu-back-art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.azu-brand{position:absolute;inset:0;display:grid;place-items:end center;padding-bottom:150px;box-sizing:border-box;overflow:hidden}
.azu-relief{position:absolute;inset:-3%;transform:translate(calc((var(--posx) - 50%)*.06*var(--depth)),calc((var(--posy) - 50%)*.06*var(--depth)));pointer-events:none}
.azu-relief::before,.azu-relief::after{position:absolute;inset:0;content:"";mask:var(--relief) 0 0/100% 100% no-repeat;-webkit-mask:var(--relief) 0 0/100% 100% no-repeat}
.azu-relief::before{background:oklch(.14 .05 150/.7);opacity:calc(var(--active)*.6);transform:translate(calc((var(--posx) - 50%)*.012),calc((var(--posy) - 50%)*.012))}
.azu-relief::after{background:linear-gradient(125deg,transparent 22%,oklch(.86 .12 190/.55) 34%,oklch(.97 .1 118/.95) 42%,oklch(.84 .13 300/.6) 50%,oklch(.9 .12 350/.45) 58%,transparent 70%) calc(100% - var(--posx)) calc(100% - var(--posy))/200% 200%;opacity:calc(.022 + var(--active)*.8);transform:translate(calc((var(--posx) - 50%)*-.008),calc((var(--posy) - 50%)*-.008))}
.azu-brand-logo{position:relative;z-index:1;display:block;width:300px;transform:translate(calc((var(--posx) - 50%)*.1),calc((var(--posy) - 50%)*.1));filter:drop-shadow(0 -1.5px 0 oklch(1 0 0/.4)) drop-shadow(0 3px 0 oklch(.12 .05 150/.6)) drop-shadow(0 14px 18px oklch(0 0 0/.45))}
.azu .azu-brand-word{position:relative;display:block;width:100%;height:auto}
.azu-brand-foil{position:absolute;inset:0;background:linear-gradient(110deg,transparent 28%,oklch(1 0 0/.85) 40%,oklch(.86 .12 190/.8) 47%,oklch(.78 .14 290/.8) 54%,oklch(.86 .15 345/.75) 61%,transparent 74%) calc(100% - var(--posx)) 0/320% 100%;mix-blend-mode:hard-light;opacity:calc(.3 + var(--active)*.7);mask:var(--logo-foil) 0 0/100% 100% no-repeat;-webkit-mask:var(--logo-foil) 0 0/100% 100% no-repeat;pointer-events:none}
@media (pointer:coarse){.azu-glare{mix-blend-mode:normal;opacity:calc(var(--active)*.35)}}
@media (prefers-reduced-motion:no-preference){.holo-stage--azulejo .azu-foil{animation:azu-drift 8s ease-in-out 3 alternate forwards}}
@keyframes azu-drift{from{--drift:-22%}to{--drift:26%}}
@media (prefers-reduced-motion:reduce){.azu-photo::after,.azu-glare{display:none}.azu-relief::after{opacity:.12}}
`;

/**
 * Only on a card whose photo is in layers. The stage is 400 by 500, placed like a cover image in
 * the photo, which is 300 to 500 tall. Each layer slides against the tilt by its depth and has
 * its own foil, which blends only with that layer (the slide makes each one a stacking context).
 */
export const AZULEJO_LAYER_STYLES = String.raw`
.azu-layers{position:absolute;top:calc((var(--rows,4)*100px - 500px)*var(--ly,.5));left:0;width:400px;height:500px;pointer-events:none}
.azu-layer{position:absolute;isolation:isolate;translate:calc((50% - var(--mx))*var(--d)*.09) calc((50% - var(--my))*var(--d)*.06)}
.azu-layer>img{display:block;width:100%;height:100%}
.azu-layer.is-cut{-webkit-mask:var(--mask) 0 0/100% 100% no-repeat;mask:var(--mask) 0 0/100% 100% no-repeat}
.azu-layer-foil{--x:calc(var(--posx) + var(--drift));position:absolute;inset:0;background:repeating-linear-gradient(115deg,oklch(.62 .2 350) 0,oklch(.7 .16 85) 7%,oklch(.68 .19 150) 14%,oklch(.64 .15 205) 21%,oklch(.56 .2 285) 28%,oklch(.62 .2 350) 35%) var(--x) var(--posy)/300% 300%;-webkit-mask:var(--foil) 0 0/100% 100% no-repeat;mask:var(--foil) 0 0/100% 100% no-repeat;mix-blend-mode:color-dodge;opacity:calc(.5 + var(--active)*.5)}
.azu-layer-foil[data-self]{mix-blend-mode:overlay;opacity:calc(.3 + var(--active)*.5)}
@media (prefers-reduced-motion:no-preference){.azu-layer-foil{animation:azu-drift 8s ease-in-out 3 alternate forwards}}
body:has(.holo-reveal) .holo-published-card:not([data-revealed]) .azu-layer-foil{animation-play-state:paused}
@media (prefers-reduced-motion:reduce){.azu-layer{translate:none}}
`;

/**
 * Fits the words. Runs in the preview and in the published page, from this same text, always
 * at 500 by 700: what it decides here is what it decides there.
 */
export const AZULEJO_SCRIPT = String.raw`
(() => {
  // The most even split. A short title is one line, a long one gets a third.
  const lines = (text) => {
    const words = text.trim().split(/\s+/);
    const split = (from, count) => {
      const rest = words.slice(from).join(" ");
      if (count === 1 || from === words.length - 1) return [rest];
      let best = [rest];
      for (let at = from + 1; at < words.length; at++) {
        const option = [words.slice(from, at).join(" "), ...split(at, count - 1)];
        const widest = (list) => Math.max(...list.map((line) => line.length));
        if (widest(option) < widest(best)) best = option;
      }
      return best;
    };
    return split(0, text.length > 30 ? 3 : text.length > 9 ? 2 : 1);
  };
  const scale = (card) => {
    if (card.offsetWidth) card.style.setProperty("--s", card.offsetWidth / 500);
  };
  // Narrow letters have less room between them, so they are set less tight.
  const look = (size, stretch) => "font-size:" + size + "em;font-stretch:" + stretch.toFixed(1) +
    "%;letter-spacing:" + (Math.max(0, 100 - stretch) * .0008 - .05).toFixed(4) + "em";
  const fit = (card) => {
    const copy = card.querySelector(".azu-copy");
    const title = card.querySelector(".azu-title");
    if (!copy || !title || !card.offsetWidth) return;
    scale(card);
    const set = (name, value) => card.style.setProperty(name, value);
    let fitted = [];
    // While it is being written, the title is plain text.
    if (document.activeElement !== title) {
      const text = title.textContent.replace(/\s+/g, " ").trim();
      title.replaceChildren(...lines(text).flatMap((line, index) => {
        const span = document.createElement("span");
        span.className = "azu-line";
        span.textContent = line;
        return index ? [" ", span] : [span];
      }));
      set("--t", 1);
      // Widths at the ends and the middle of the width axis: between them it is a straight line.
      fitted = [...title.children].map((line) => ({ line, widths: [50, 100, 150].map((stretch) => {
        line.style.cssText = look(1, stretch);
        return line.offsetWidth;
      }) }));
    }
    const room = title.clientWidth - 1;
    const size = (t, m) => {
      set("--t", t);
      set("--m", m);
      for (const { line, widths: [narrow, normal, wide] } of fitted) {
        const target = room / t;
        const stretch = target < normal
          ? 50 + 50 * (target - narrow) / (normal - narrow)
          : 100 + 50 * (target - normal) / (wide - normal);
        const kept = Math.max(50, Math.min(150, stretch));
        const width = kept < 100
          ? narrow + (normal - narrow) * (kept - 50) / 50
          : normal + (wide - normal) * (kept - 100) / 50;
        line.style.cssText = look(Math.min(fitted.length > 1 ? 1.2 : 1.55, target / width).toFixed(3), kept);
      }
    };
    const parts = [...copy.children];
    const free = () => copy.clientHeight - 45 - parts.reduce((sum, part) => sum + part.offsetHeight, 0);
    const steps = [[1, 1.4, 60], [1, 1.2, 45], [1, 1, 0], [.92, .95, 0], [.84, .92, 0], [.76, .9, 0]];
    const last = [[.7, .85, 0], [.62, .8, 0], [.55, .75, 0], [.5, .7, 0], [.46, .65, 0], [.42, .6, 0]];
    const photo = card.querySelector(".holo-photo");
    const asked = Number(card.dataset.rows) || (photo.naturalWidth > photo.naturalHeight * 1.6 ? 3 : 4);
    for (let rows = asked; rows >= 3; rows--) {
      set("--rows", rows);
      for (const [t, m, spare] of rows > 3 ? steps : [...steps, ...last]) {
        size(t, m);
        if (free() >= spare) {
          // Long words: the steps are coarse, so what is left under the title goes to the letters.
          if (m < .9) {
            let bigger = m + .06;
            do size(t, bigger -= .01); while (bigger > m + .005 && free() < 0);
            if (bigger <= m + .005) size(t, m);
          }
          copy.removeAttribute("data-over");
          return;
        }
      }
    }
    copy.setAttribute("data-over", ""); // dozens of line breaks: the words scroll
  };
  const mount = (card) => {
    const observer = new ResizeObserver(() => scale(card));
    observer.observe(card);
    fit(card);
    const photo = card.querySelector(".holo-photo");
    const onLoad = () => fit(card);
    photo.addEventListener("load", onLoad);
    document.fonts?.load("880 65px Anybody", card.querySelector(".azu-copy")?.textContent || " ").then(() => fit(card), () => {});
    return () => {
      observer.disconnect();
      photo.removeEventListener("load", onLoad);
    };
  };
  window.azulejo = { lines, fit, mount };
  const published = document.querySelector(".holo-stage--standalone .holo-card");
  if (published) mount(published);
  // On a touch screen the card takes the pointer to tilt; the link of the seal keeps its own tap.
  document.querySelector(".holo-stage--standalone .holo-chip")?.addEventListener("pointerdown", (event) => event.stopPropagation());
})();
`;

declare global {
  interface Window {
    /** Set by AZULEJO_SCRIPT. */
    azulejo?: {
      lines(text: string): string[];
      fit(card: HTMLElement): void;
      mount(card: HTMLElement): () => void;
    };
  }
}
