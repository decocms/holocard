// Brands: a company's look on the back of a card. Only the owner (MCP_AUTH_TOKEN) may pick one,
// over the API or the admin MCP. The drawing is ours, fixed here: no brand text or markup comes
// from a request or a model.

export interface Brand {
  /** What the card's page is called, in place of "Holocard". */
  name: string;
  /** Ground of the back. */
  ground: string;
  /**
   * The six colors of an azulejo card (see Palette in azulejo.ts) in place of the theme's: the page,
   * its wall, the browser bars, the tiles and the words' panel. The theme keeps its shapes.
   */
  palette: { deep: string; mid: string; dark: string; hot: string; pale: string; pop: string };
  /** The logo, as fixed SVG markup, drawn at the center of the back, in front of the relief. */
  logo: string;
  /** CSS mask of the logo's outline only: where its foil sweep shines. */
  logoFoil: string;
  /**
   * The relief behind the logo, far to near: alpha masks under public/ that only show in the
   * holographic sheen when the card tilts. depth: how much each layer moves with the tilt.
   */
  relief: ReadonlyArray<{ src: string; depth: number }>;
}

// deco: the official outline-negative wordmark from deco's /design brand kit
// (deco-sites/decocms-tanstack/public/design/deco-outline-negative.svg): the lime contour of the
// whole word, with the letters cut in deco green, so it stands out on the green ground.
// Never the letters alone on a ground they blend into, and never the d icon beside the word.
const DECO_LIME = "#d0ec1a";
const DECO_GREEN = "#07401a";
const DECO_OUTLINE = "M29.6499 20C27.3536 20 25.8721 19.2593 24.835 18.4444C24.6128 18.5926 24.4647 18.7407 24.1684 18.8889C22.1684 19.9259 19.9462 20 19.1313 20C15.8721 20 14.1684 18.5926 13.3536 17.4074C13.2795 17.3333 13.2054 17.1852 13.1313 17.1111C11.6499 18.8889 9.72393 20 6.83504 20C4.31652 20 2.24245 19.037 1.05726 17.3333C-0.202 15.4815 -0.350148 12.963 0.686889 10.2963C2.0943 6.74074 5.27948 4.59259 9.20541 4.59259C9.27948 4.59259 9.27948 4.59259 9.35356 4.59259C9.35356 4.51852 9.35356 4.37037 9.35356 4.2963C9.27948 3.03704 10.0943 1.92593 11.2795 1.55556L14.761 0.222222C15.1313 0.0740741 15.5017 0 15.8721 0C16.9832 0 18.0202 0.592593 18.5387 1.62963L20.0202 4.66667C20.4647 4.59259 20.9091 4.59259 21.3536 4.59259C23.5017 4.59259 25.2054 5.33333 26.3165 6.66667C28.0202 5.33333 30.1684 4.59259 32.5387 4.59259C33.798 4.59259 34.9832 4.81481 35.8721 5.25926C36.1684 5.40741 36.4647 5.55556 36.6869 5.77778C38.0202 5.03704 39.5758 4.59259 41.2795 4.59259C43.7239 4.59259 45.798 5.55556 46.9832 7.25926C48.2424 9.03704 48.4647 11.4815 47.6499 13.9259C46.3165 17.6296 42.9091 20 38.9091 20C37.2054 20 35.6499 19.5556 34.4647 18.6667C34.2425 18.8889 33.9461 19.1111 33.6499 19.1852C32.5387 19.7037 31.1313 19.9259 29.7239 20H29.6499Z";
const DECO_LETTERS = "M39.3532 15.1113C37.7235 15.1113 37.5013 13.5557 37.9457 12.0002C38.3161 10.7409 39.2791 9.48166 40.6865 9.48166C42.3902 9.48166 42.5383 11.1854 42.0198 12.6668C41.7235 13.9261 40.7606 15.1113 39.3532 15.1113ZM38.9087 17.4076C41.7235 17.4076 44.168 15.852 45.205 13.0372C46.242 10.0743 45.0569 7.18537 41.2791 7.18537C38.242 7.18537 35.8717 9.11129 34.9828 11.6298C34.0198 14.4446 35.0569 17.4076 38.9087 17.4076ZM29.6495 17.4076C30.7606 17.4076 31.8717 17.1854 32.6865 16.815C32.9828 16.0743 32.9828 15.3335 32.7606 14.5928C32.242 14.815 31.4272 15.0372 30.6865 15.0372C28.5383 15.0372 28.3902 13.4817 28.8346 12.1483C29.3532 10.7409 30.6124 9.55574 32.6124 9.55574C33.1309 9.55574 33.6495 9.62981 33.9457 9.85203C34.4643 9.11129 34.8346 8.37055 34.9087 7.62981C34.4643 7.40759 33.6495 7.25944 32.6124 7.25944C29.2791 7.25944 26.6865 9.18537 25.7976 11.852C24.8346 14.2965 25.5013 17.4076 29.6495 17.4076ZM18.242 11.3335C18.8346 10.0743 19.7235 9.33351 20.8346 9.33351C21.8717 9.33351 22.0198 9.92611 21.8717 10.3706C21.6495 10.9631 20.8346 11.3335 18.242 11.3335ZM19.205 17.4076C20.3161 17.4076 21.7976 17.1854 23.0569 16.5928C23.2791 15.9261 23.2791 15.1854 22.9828 14.4446C22.168 14.815 21.0569 15.1113 20.0198 15.1113C18.5383 15.1113 17.7235 14.5928 17.7235 13.4076C21.7976 13.4817 23.9457 12.7409 24.6865 10.9631C25.3532 9.11129 24.168 7.25944 21.3532 7.25944C18.3161 7.25944 16.0939 9.40759 15.205 11.778C14.3902 14.2224 14.9087 17.4076 19.205 17.4076ZM6.90871 17.4076C9.72352 17.4076 11.3532 16.1483 13.205 12.1483C14.242 10.0002 15.0569 7.85203 16.0939 5.70388L17.2791 6.07425C17.5754 6.14833 17.7976 6.00018 17.6495 5.70388L16.242 2.74092C16.0198 2.59277 15.7976 2.59277 15.6495 2.59277L12.0939 3.92611C11.7976 4.00018 11.7976 4.29648 12.0939 4.37055L13.205 4.815C12.3161 6.815 11.2791 9.77796 10.3902 11.6298C9.42723 13.7039 8.90871 15.1854 7.27908 15.1854C5.64945 15.1854 5.35315 13.9261 6.01982 12.0743C6.83464 9.92611 8.16797 9.33351 9.72352 9.77796C10.168 9.18537 10.4643 8.29648 10.6124 7.48166C10.168 7.33351 9.64945 7.33351 9.20501 7.33351C6.68649 7.33351 4.24204 8.59277 3.20501 11.3335C1.87167 14.6668 3.13093 17.4076 6.90871 17.4076Z";

/** The outline minus the letters, as a mask image. */
const outlineMask = (viewBox: string, outline: string, letters: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><mask id="m"><path d="${outline}" fill="#fff"/><path d="${letters}" fill="#000"/></mask><rect width="100%" height="100%" fill="#fff" mask="url(#m)"/></svg>`,
  )}")`;

export const BRANDS = {
  deco: {
    name: "deco",
    ground: DECO_GREEN,
    // deco greens (the d chat bubble sheet in deco-design, and @decocms/ui) with lime for the loud
    // tiles; the words sit on lime tint (--brand-lime-tint) in the darkest green.
    palette: { deep: DECO_GREEN, mid: "#0e5a27", dark: "#052e12", hot: DECO_LIME, pale: "#eff6cc", pop: DECO_LIME },
    logo: `<svg class="azu-brand-word" viewBox="0 0 49 20" role="img" aria-label="deco"><path d="${DECO_OUTLINE}" fill="${DECO_LIME}"/><path d="${DECO_LETTERS}" fill="${DECO_GREEN}"/></svg>`,
    logoFoil: outlineMask("0 0 49 20", DECO_OUTLINE, DECO_LETTERS),
    // Rio from Guanabara Bay (Corcovado and the hills, Pão de Açúcar, the sea), drawn once by
    // google/gemini-nano-banana-3 as a grayscale relief and split by depth.
    relief: [
      { src: "/brands/deco/rio-far.webp", depth: 0.45 },
      { src: "/brands/deco/rio-sea.webp", depth: 0.6 },
      { src: "/brands/deco/rio-near.webp", depth: 0.75 },
    ],
  },
} as const satisfies Record<string, Brand>;

export type BrandId = keyof typeof BRANDS;
export const BRAND_IDS = Object.keys(BRANDS) as [BrandId, ...BrandId[]];

export function isBrandId(value: unknown): value is BrandId {
  return typeof value === "string" && Object.hasOwn(BRANDS, value);
}
