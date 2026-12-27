// The page of a cartão híbrido: scenery, the person's own photo through a matte, the things in
// front, and the words as real text, with the same tilt as every card. Until it is paid, only
// its owner sees the front; everyone else gets the back, locked, with nothing of the front in it.
import { FONT_PATH, FONT_STACK, fontFaces } from "./azulejo";
import { escapeHtml, interactionScript } from "./card";
import { CARD_STYLES, whatsappUrl } from "./card-styles";
import type { CardManifest } from "./types";

/** R$ 2,99 unlocks the link of one card for everyone. */
export const HYBRID_PRICE_CENTS = 299;
/** A card nobody paid for is erased after this. */
export const HYBRID_UNPAID_DAYS = 7;
export const HYBRID_MESSAGE_MAX = 200;
export const HYBRID_OCCASIONS = {
  aniversario: "Feliz aniversário",
  natal: "Feliz Natal",
  "ano-novo": "Feliz ano-novo",
  amor: "Com amor",
  obrigado: "Obrigado",
  amizade: "Amizade",
  conquista: "Conquista",
} as const;
export type HybridOccasion = keyof typeof HYBRID_OCCASIONS;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Everything the page needs besides the files. Written by the workflow, never by a person. */
export interface HybridLayout {
  version: 1;
  /** Where the photo stands on the 500 by 700 board, in units. */
  person: { x: number; y: number; w: number; h: number };
  /** Sides where the photo cuts the person inside the card: they fade into the art. */
  fade?: { left: boolean; right: boolean; bottom: boolean };
  heads: Box[];
  /** Moves the front pieces down, in units, so that they cover no face. */
  frontShift: number;
  /** Where the words begin. Below it the ground is solid. */
  textTop: number;
  palette: { ground: string; ink: string; a: string; b: string; foil: string };
  /** The colour of the words, checked for contrast on the ground. */
  words: string;
  light: "left" | "right" | "top" | "front";
}

export interface HybridFileUrls {
  photo: string;
  mask: string;
  background: string;
  front: string;
  backgroundFoil: string;
  frontFoil: string;
}

/** What a page of this card is: the whole card, the owner's whole card with the price, or the locked back. */
export type HybridView =
  | { kind: "open"; files: HybridFileUrls; layout: HybridLayout }
  | { kind: "owner"; files: HybridFileUrls; layout: HybridLayout; payUrl: string }
  | { kind: "making"; owner: boolean }
  | { kind: "locked" };

export interface HybridPageOptions {
  canonicalUrl: string;
  socialImageUrl: string;
  productUrl: string;
  /** Hosted cards: share, make your own, report. */
  actions?: { createUrl: string; reportUrl: string };
  /** A file that travels alone embeds the latin font. */
  fontUrl?: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const color = (value: string, fallback: string) => (HEX.test(value) ? value : fallback);
const n = (value: number) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : 0);

export const hybridShareText = (url: string) => `Fiz um cartão pra você ✨ Abre e mexe o celular: ${url}`;

const STYLES = String.raw`
html,body{margin:0;height:100%;overflow:hidden;background:var(--deep);color-scheme:dark;overscroll-behavior:none}
body{font-family:${FONT_STACK};color:white}
.page{position:fixed;inset:0;display:grid;grid-template:minmax(0,1fr) auto/minmax(0,1fr);place-items:center;gap:12px;height:var(--app-height,100svh);padding:max(12px,env(safe-area-inset-top)) 12px max(12px,env(safe-area-inset-bottom));box-sizing:border-box}
.page::before{content:"";position:fixed;inset:-20%;background:radial-gradient(60% 45% at 50% 40%,color-mix(in oklch,var(--ground) 55%,transparent),transparent 70%);filter:blur(30px);pointer-events:none}
.hy-stage{--u:calc(var(--card-width,min(94vw,500px))/500);position:relative;width:var(--card-width,min(94vw,500px))}
.hy-stage .holo-card{border-radius:calc(14*var(--u));cursor:pointer;box-shadow:none;filter:drop-shadow(0 calc(26*var(--u)) calc(30*var(--u)) oklch(0 0 0/.5))}
.hy-flipper{position:absolute;inset:0;transform-style:preserve-3d;transition:transform 900ms cubic-bezier(.65,0,.35,1)}
.hy-card[data-state="closed"] .hy-flipper{transform:rotateY(180deg)}
.hy-face{position:absolute;inset:0;overflow:hidden;border-radius:inherit;backface-visibility:hidden;-webkit-backface-visibility:hidden;background:var(--ground)}
.hy-back{transform:rotateY(180deg);display:grid;place-items:center;text-align:center;color:var(--words)}
.hy-card--locked .hy-back{transform:none}
.hy-board{position:absolute;left:0;top:0;width:500px;height:700px;transform:scale(var(--k,1));transform-origin:0 0}
.hy-layer{position:absolute;display:block}
.hy-bg{left:-3%;top:-3%;width:106%;height:106%;object-fit:cover;translate:calc((50% - var(--mx))*.04) calc((50% - var(--my))*.04)}
.hy-person{left:calc(var(--px)*1px);top:calc(var(--py)*1px);width:calc(var(--pw)*1px);height:calc(var(--ph)*1px);-webkit-mask:var(--mask) 0 0/100% 100% no-repeat,var(--fade-x),var(--fade-y);-webkit-mask-composite:source-in;mask:var(--mask) 0 0/100% 100% no-repeat,var(--fade-x),var(--fade-y);mask-composite:intersect;translate:calc((50% - var(--mx))*.025) calc((50% - var(--my))*.02);filter:drop-shadow(calc(var(--sx)*1px) 10px 14px oklch(0 0 0/.35))}
.hy-person img{display:block;width:100%;height:100%}
.hy-front{left:-5%;top:calc(-5% + var(--shift)*1px);width:110%;height:110%;object-fit:cover;translate:calc((50% - var(--mx))*.09) calc((50% - var(--my))*.06)}
.hy-foil{-webkit-mask:var(--foil) center/cover no-repeat;mask:var(--foil) center/cover no-repeat;background:repeating-linear-gradient(115deg,oklch(.82 .17 350) 0,oklch(.9 .15 85) 7%,oklch(.88 .17 150) 14%,oklch(.84 .14 205) 21%,oklch(.76 .17 285) 28%,oklch(.82 .17 350) 35%) var(--posx) var(--posy)/300% 300%;mix-blend-mode:color-dodge;opacity:calc(.28 + var(--active)*.6);pointer-events:none}
.hy-foil--bg{left:-3%;top:-3%;width:106%;height:106%;translate:calc((50% - var(--mx))*.04) calc((50% - var(--my))*.04)}
.hy-foil--person{inset:0;-webkit-mask:none;mask:none;mix-blend-mode:overlay;opacity:calc(.18 + var(--active)*.42)}
.hy-foil--front{left:-5%;top:calc(-5% + var(--shift)*1px);width:110%;height:110%;translate:calc((50% - var(--mx))*.09) calc((50% - var(--my))*.06)}
.hy-words{left:0;right:0;bottom:0;top:calc(var(--tt)*1px - 70px);display:flex;flex-direction:column;overflow:hidden;padding:70px 34px 30px;background:linear-gradient(to bottom,transparent,var(--ground) 70px);color:var(--words);text-align:center}
.hy-words>:first-child{margin-top:auto}
.hy-kicker{font-size:17px;font-weight:800;font-stretch:125%;letter-spacing:.14em;text-transform:uppercase;opacity:.82}
.hy-message{margin:8px 0 0;font-size:var(--fs,44px);font-weight:860;font-stretch:88%;line-height:1.02;letter-spacing:-.025em;text-wrap:balance;overflow-wrap:anywhere}
.hy-signature{margin-top:12px;font-size:19px;font-weight:650}
.hy-glare{inset:0;background:radial-gradient(circle at var(--mx) var(--my),oklch(1 0 0/.55),transparent 42%);mix-blend-mode:overlay;opacity:var(--active);pointer-events:none}
.hy-cover{position:absolute;inset:0;background:radial-gradient(120% 80% at 50% 0%,color-mix(in oklch,var(--a) 70%,transparent),transparent 60%),radial-gradient(90% 70% at 50% 110%,color-mix(in oklch,var(--b) 75%,transparent),transparent 65%),var(--ground)}
.hy-cover::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(115deg,oklch(.82 .17 350) 0,oklch(.9 .15 85) 7%,oklch(.88 .17 150) 14%,oklch(.84 .14 205) 21%,oklch(.76 .17 285) 28%,oklch(.82 .17 350) 35%) var(--posx) var(--posy)/300% 300%;mix-blend-mode:color-dodge;opacity:calc(.22 + var(--active)*.5)}
.hy-back-copy{position:relative;z-index:1;display:grid;gap:calc(10*var(--u));padding:calc(40*var(--u))}
.hy-star{font-size:calc(120*var(--u));line-height:1;color:var(--foil);text-shadow:0 0 calc(30*var(--u)) color-mix(in oklch,var(--foil) 60%,transparent)}
.hy-back-copy strong{font-size:calc(46*var(--u));font-weight:880;font-stretch:92%;line-height:.98;letter-spacing:-.03em;text-wrap:balance}
.hy-back-copy small{font-size:max(15px,calc(20*var(--u)));font-weight:650}
.hy-mark{position:absolute;bottom:calc(22*var(--u));left:0;right:0;text-align:center;font-size:max(13px,calc(17*var(--u)));font-weight:800;letter-spacing:.04em;opacity:.8}
.hy-card[data-state="open"] .hy-bg{animation:hy-bg 1100ms cubic-bezier(.16,1,.3,1) both}
.hy-card[data-state="open"] .hy-person{animation:hy-rise 1000ms 380ms cubic-bezier(.16,1,.3,1) both}
.hy-card[data-state="open"] .hy-front,.hy-card[data-state="open"] .hy-foil--front{animation:hy-front 1000ms 620ms cubic-bezier(.16,1,.3,1) both}
.hy-card[data-state="open"] .hy-words>*{animation:hy-words 700ms cubic-bezier(.16,1,.3,1) both}
.hy-card[data-state="open"] .hy-kicker{animation-delay:950ms}.hy-card[data-state="open"] .hy-message{animation-delay:1050ms}.hy-card[data-state="open"] .hy-signature{animation-delay:1200ms}
.hy-card[data-state="open"] .hy-foil--bg{animation:hy-shine 1600ms 900ms ease-out both}
@keyframes hy-bg{from{scale:1.14;filter:blur(8px) saturate(.6);opacity:.4}}
@keyframes hy-rise{from{transform:translateY(90px) scale(.96);opacity:0}}
@keyframes hy-front{from{transform:translateY(160px);opacity:0}}
@keyframes hy-words{from{transform:translateY(18px);opacity:0}}
@keyframes hy-shine{from{background-position:0% 0%;opacity:1}}
.pay-bar{position:fixed;z-index:30;left:12px;right:12px;top:max(10px,env(safe-area-inset-top));display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:center;max-width:520px;margin:0 auto;padding:10px 14px;background:white;color:#1b1210;font-size:15px;font-weight:650;text-align:center}
.pay-bar a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;background:var(--deep);color:white;font-weight:850;text-decoration:none}
.card-actions{position:relative;z-index:1;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 14px;width:min(100%,420px);visibility:hidden}
.hy-stage:has([data-state="open"]) ~ .card-actions{visibility:visible}
.card-actions a{display:inline-flex;align-items:center;min-height:44px;color:white;font-size:15px;font-weight:700;text-underline-offset:4px}
.card-actions .card-action-whatsapp{flex:1 0 100%;justify-content:center;min-height:54px;background:oklch(.8 .19 150);color:oklch(.2 .05 155);font-size:17px;font-weight:850;text-decoration:none}
.card-actions .card-action-quiet{color:oklch(1 0 0/.75);font-size:14px;font-weight:450}
.card-actions a:focus-visible,.hy-card:focus-visible{outline:3px solid white;outline-offset:4px}
@media (prefers-reduced-motion:reduce){.hy-flipper{transition:none}.hy-card[data-state="open"] *{animation:none!important}.hy-bg,.hy-person,.hy-front,.hy-foil{translate:none!important}}
`;

/** Fits the phrase in its box, biggest first. Runs on the page, with the real font. */
const FIT_SCRIPT = String.raw`
(() => {
  const words = document.querySelector(".hy-words");
  const message = document.querySelector(".hy-message");
  const card = document.querySelector(".hy-card");
  const scale = () => {
    const width = card?.getBoundingClientRect().width;
    if (width) card.style.setProperty("--k", String(card.offsetWidth / 500));
  };
  scale();
  addEventListener("resize", () => requestAnimationFrame(scale));
  const fit = () => {
    if (!words || !message) return;
    for (let size = 52; size >= 20; size -= 2) {
      message.style.setProperty("--fs", size + "px");
      if (words.scrollHeight <= words.clientHeight + 1 && message.scrollWidth <= message.clientWidth + 1) break;
    }
  };
  fit();
  document.fonts?.ready.then(fit);
  // Inside the site's own preview, the site shows the price itself.
  if (self !== top) for (const node of document.querySelectorAll(".pay-bar,.card-actions")) node.remove();
  if (!card || card.dataset.state !== "closed") return;
  const open = () => {
    if (card.dataset.state === "open") return;
    card.dataset.state = "open";
    card.setAttribute("aria-label", card.dataset.label || "");
    navigator.sendBeacon?.("/e", JSON.stringify({ name: "card_open", path: location.pathname, from: "cartao" }));
  };
  card.addEventListener("click", open);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); }
  });
})();
`;

function front(layout: HybridLayout, files: HybridFileUrls, manifest: CardManifest): string {
  const { person } = layout;
  const shadow = layout.light === "left" ? 8 : layout.light === "right" ? -8 : 0;
  // 60 units of fade, as a share of the photo's own size.
  const fx = Math.min(30, (60 / Math.max(1, person.w)) * 100);
  const fy = Math.min(30, (60 / Math.max(1, person.h)) * 100);
  const fadeX = `linear-gradient(to right,${layout.fade?.left ? `transparent,black ${n(fx)}%` : "black,black"},${layout.fade?.right ? `black ${n(100 - fx)}%,transparent` : "black"})`;
  const fadeY = layout.fade?.bottom ? `linear-gradient(black ${n(100 - fy)}%,transparent)` : "linear-gradient(black,black)";
  return `<div class="hy-face hy-front-face">
        <div class="hy-board" data-layout="${escapeHtml(JSON.stringify(layout))}" style="--px:${n(person.x)};--py:${n(person.y)};--pw:${n(person.w)};--ph:${n(person.h)};--shift:${n(layout.frontShift)};--tt:${n(layout.textTop)};--sx:${shadow};--fade-x:${fadeX};--fade-y:${fadeY};--mask:url(&quot;${escapeHtml(files.mask)}&quot;)">
          <img class="hy-layer hy-bg" src="${escapeHtml(files.background)}" alt="" />
          <span class="hy-layer hy-foil hy-foil--bg" style="--foil:url(&quot;${escapeHtml(files.backgroundFoil)}&quot;)" aria-hidden="true"></span>
          <span class="hy-layer hy-person"><img src="${escapeHtml(files.photo)}" alt="" /><span class="hy-layer hy-foil hy-foil--person" aria-hidden="true"></span></span>
          <img class="hy-layer hy-front" src="${escapeHtml(files.front)}" alt="" />
          <span class="hy-layer hy-foil hy-foil--front" style="--foil:url(&quot;${escapeHtml(files.frontFoil)}&quot;)" aria-hidden="true"></span>
          <span class="hy-layer hy-words">
            <span class="hy-kicker">${escapeHtml(manifest.occasion)}</span>
            <span class="hy-message">${escapeHtml(manifest.message)}</span>
            ${manifest.signature ? `<span class="hy-signature">${escapeHtml(manifest.signature)}</span>` : ""}
          </span>
          <span class="hy-layer hy-glare" aria-hidden="true"></span>
        </div>
      </div>`;
}

function back(title: string, note: string): string {
  return `<div class="hy-face hy-back">
        <span class="hy-cover" aria-hidden="true"></span>
        <span class="hy-back-copy"><span class="hy-star" aria-hidden="true">✦</span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(note)}</small></span>
        <span class="hy-mark">holocard ✦</span>
      </div>`;
}

export function renderHybridDocument(manifest: CardManifest, view: HybridView, options: HybridPageOptions): string {
  const layout = "layout" in view ? view.layout : null;
  const palette = layout?.palette ?? { ground: "#2b1d3a", ink: "#120c18", a: "#7a4bd0", b: "#d0407a", foil: "#e0ac3b" };
  const ground = color(palette.ground, "#2b1d3a");
  const words = layout ? color(layout.words, "#ffffff") : "#ffffff";
  const vars = `--ground:${ground};--deep:color-mix(in oklch,${ground} 35%,black);--words:${words};--a:${color(palette.a, "#7a4bd0")};--b:${color(palette.b, "#d0407a")};--foil:${color(palette.foil, "#e0ac3b")}`;
  const assetOrigin = options.productUrl.replace(/\/$/, "");
  const fontUrl = options.fontUrl ?? `${assetOrigin}${FONT_PATH}`;
  const full = view.kind === "open" || view.kind === "owner";
  // A locked page says nothing of what is inside: no words, no photo, no art.
  const title = full ? `${manifest.occasion} · Holocard` : "Um cartão holocard";
  const description = full ? manifest.message.replace(/\s+/g, " ").slice(0, 180) : "Um cartão feito com uma foto e um brilho. Abre no navegador.";
  const label = full ? `${manifest.occasion}. ${manifest.message}${manifest.signature ? `. ${manifest.signature}` : ""}` : "";
  const card = full
    ? `<div class="holo-card hy-card" role="button" tabindex="0" data-state="closed" data-label="${escapeHtml(label)}" aria-label="Tem um cartão para você. Toque para abrir.">
      <span class="hy-flipper">
      ${front(view.layout, view.files, manifest)}
      ${back("Tem um cartão para você.", "Toque para abrir")}
      </span>
    </div>`
    : `<div class="holo-card hy-card hy-card--locked" role="img" aria-label="${view.kind === "making" && view.owner ? "Seu cartão está ficando pronto." : "Este cartão ainda não foi liberado."}">
      ${view.kind === "making" && view.owner ? back("Seu cartão está ficando pronto.", "Leva uns dois minutos. Esta página se atualiza sozinha.") : back("Este cartão ainda não foi liberado.", "Volte daqui a pouco.")}
    </div>`;
  const shareUrl = whatsappUrl(hybridShareText(options.canonicalUrl));
  const actions =
    view.kind === "open" && options.actions
      ? `
    <nav class="card-actions" aria-label="Opções do cartão">
      <a class="card-action-whatsapp" data-event="share_whatsapp" href="${escapeHtml(shareUrl)}" target="_blank" rel="noopener">Mandar no WhatsApp</a>
      <a data-event="card_cta_click" href="${escapeHtml(options.actions.createUrl)}">Faça o seu com uma foto ✦</a>
      <a class="card-action-quiet" data-event="report_click" href="${escapeHtml(options.actions.reportUrl)}">Denunciar</a>
    </nav>`
      : !full && options.actions
        ? `
    <nav class="card-actions" style="visibility:visible" aria-label="Holocard">
      <a data-event="card_cta_click" href="${escapeHtml(options.actions.createUrl)}">Faça um cartão com a sua foto ✦</a>
    </nav>`
        : "";
  const payBar =
    view.kind === "owner"
      ? `
  <p class="pay-bar" role="status">Só você está vendo este cartão. <a href="${escapeHtml(view.payUrl)}">Liberar o link por R$ 2,99</a></p>`
      : "";
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <meta name="robots" content="noindex" />
  <link rel="icon" href="${escapeHtml(`${assetOrigin}/favicon.svg`)}" type="image/svg+xml" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="theme-color" content="${ground}" />${
    view.kind === "making" && view.owner ? '\n  <meta http-equiv="refresh" content="8" />' : ""
  }
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(options.socialImageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:locale" content="pt_BR" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${escapeHtml(options.socialImageUrl)}" />
  <link rel="canonical" href="${escapeHtml(options.canonicalUrl)}" /><meta property="og:url" content="${escapeHtml(options.canonicalUrl)}" />
  <style>${fontFaces(assetOrigin, fontUrl)}${CARD_STYLES}${STYLES}</style>
</head>
<body style="${vars}">${payBar}
  <main class="page">
    <div class="holo-stage holo-stage--standalone hy-stage">
    ${card}
    </div>${actions}
  </main>
  <script>${interactionScript(true)}${FIT_SCRIPT}</script>
</body>
</html>`;
}
