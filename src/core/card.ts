import { renderSVG } from "uqr";
import {
  askedRows,
  AZULEJO_SCRIPT,
  AZULEJO_STYLES,
  azulejoColors,
  azulejoPatterns,
  azulejoStrips,
  azulejoVars,
  FONT_PATH,
  FONT_STACK,
  fontFaces,
  photoRows,
  showsOccasion,
} from "./azulejo";
import { brCode } from "./brcode";
import { caixinhaShareText } from "./caixinha";
import { type CardLink, LINK_LABELS, linkDetail, linkHref, proShareText } from "./profissional";
import { type CardManifest, CardManifestSchema } from "./types";

export const CARD_STYLES = String.raw`
.holo-stage{--holo-ink:oklch(.18 .025 345);--holo-paper:oklch(.985 .008 345);--holo-rose:oklch(.64 .22 353);--holo-aqua:oklch(.79 .13 196);--holo-sun:oklch(.84 .16 86);--holo-violet:oklch(.65 .2 305);--holo-mint:oklch(.78 .13 160);--theme-soft:oklch(.93 .055 353);--holo-back-a:oklch(.34 .14 353);--holo-back-b:oklch(.13 .025 345);position:relative;perspective:1100px;display:grid;place-items:center;width:min(92vw,520px);color:var(--holo-ink);font-family:"Atkinson Hyperlegible Next",ui-sans-serif,system-ui,sans-serif;touch-action:pan-y}
.holo-stage--standalone{width:var(--card-width,min(94vw,560px));touch-action:none}
.holo-stage *{box-sizing:border-box}
.holo-flip-toggle{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap}
.holo-card{--mx:50%;--my:50%;--posx:50%;--posy:50%;--active:0;--rx:0deg;--ry:0deg;--accent:var(--holo-rose);--frame-width:2px;position:relative;display:block;width:100%;aspect-ratio:5/7;border-radius:clamp(22px,5vw,32px);transform-style:preserve-3d;transform:rotateX(var(--rx)) rotateY(var(--ry));will-change:transform;cursor:pointer;-webkit-tap-highlight-color:transparent}
.holo-flip-toggle:focus-visible + .holo-card{outline:3px solid var(--holo-aqua);outline-offset:5px}
.holo-card[data-accent="aqua"]{--accent:var(--holo-aqua);--theme-soft:oklch(.92 .055 205);--holo-paper:oklch(.98 .018 205);--holo-back-a:oklch(.39 .12 205);--holo-back-b:oklch(.14 .035 220)}
.holo-card[data-accent="sun"]{--accent:var(--holo-sun);--theme-soft:oklch(.94 .07 86);--holo-paper:oklch(.985 .02 88);--holo-back-a:oklch(.47 .13 76);--holo-back-b:oklch(.16 .035 70)}
.holo-card[data-accent="violet"]{--accent:var(--holo-violet);--theme-soft:oklch(.92 .065 305);--holo-paper:oklch(.98 .018 305);--holo-back-a:oklch(.38 .14 305);--holo-back-b:oklch(.14 .035 310)}
.holo-card[data-accent="mint"]{--accent:var(--holo-mint);--theme-soft:oklch(.92 .055 160);--holo-paper:oklch(.98 .018 160);--holo-back-a:oklch(.39 .11 160);--holo-back-b:oklch(.14 .035 170)}
.holo-card[data-accent="natal"]{--accent:oklch(.55 .2 27);--holo-aqua:oklch(.6 .13 155);--theme-soft:oklch(.93 .055 88);--holo-paper:oklch(.985 .018 88);--holo-back-a:oklch(.46 .18 27);--holo-back-b:oklch(.22 .07 155)}
.holo-card[data-accent="natal"] .holo-occasion{color:oklch(.46 .18 27)}
.holo-card[data-accent="natal"] .holo-title{color:oklch(.3 .085 155)}
.holo-card[data-accent="custom"]{--accent:var(--custom-color);--theme-soft:color-mix(in oklch,var(--custom-color) 24%,white);--holo-paper:color-mix(in oklch,var(--custom-color) 10%,white);--holo-back-a:color-mix(in oklch,var(--custom-color) 58%,black);--holo-back-b:color-mix(in oklch,var(--custom-color) 18%,black)}
.holo-card{--holo:repeating-linear-gradient(125deg,oklch(.76 .18 25/.58) 0%,oklch(.88 .15 88/.58) 8%,oklch(.85 .17 145/.58) 16%,oklch(.85 .13 195/.58) 24%,oklch(.72 .16 265/.58) 32%,oklch(.76 .2 320/.58) 40%,oklch(.76 .18 25/.58) 48%)}
.holo-flipper{position:relative;display:block;width:100%;height:100%;padding:var(--frame-width);border-radius:clamp(22px,5vw,32px);transform-style:preserve-3d;transition:transform 1s cubic-bezier(.22,.9,.24,1);background:linear-gradient(145deg,oklch(.88 .018 345),white 18%,oklch(.75 .025 345) 42%,white 57%,oklch(.8 .02 345) 78%,white),var(--holo);background-blend-mode:overlay;background-size:100% 100%,300% 300%;background-position:0 0,var(--posx) var(--posy);box-shadow:0 45px 90px -34px oklch(.04 .02 345/.8),0 14px 34px -18px oklch(.04 .02 345/.55)}
.holo-card[data-frame="gold"],.holo-card[data-frame="prism"],.holo-card[data-frame="ink"],.holo-card[data-frame="copper"],.holo-card[data-frame="pearl"]{--frame-width:3px}
.holo-card[data-frame="gold"] .holo-flipper{background:linear-gradient(135deg,oklch(.7 .13 78),oklch(.95 .12 92) 18%,oklch(.58 .11 68) 43%,oklch(.92 .11 88) 66%,oklch(.52 .1 63));box-shadow:0 45px 90px -34px oklch(.18 .08 70/.85),0 14px 34px -18px oklch(.28 .1 75/.55)}
.holo-card[data-frame="prism"] .holo-flipper{background:var(--holo);background-size:260% 260%;background-position:var(--posx) var(--posy);box-shadow:0 45px 90px -34px color-mix(in oklch,var(--accent) 45%,black),0 0 24px color-mix(in oklch,var(--accent) 30%,transparent)}
.holo-card[data-frame="ink"] .holo-flipper{background:linear-gradient(145deg,oklch(.09 .02 345),color-mix(in oklch,var(--accent) 38%,oklch(.12 .02 345)),oklch(.06 .01 345));box-shadow:0 45px 90px -30px oklch(.02 0 0/.9),0 14px 34px -18px oklch(.02 0 0/.65)}
.holo-card[data-frame="copper"] .holo-flipper{background:linear-gradient(140deg,oklch(.43 .12 48),oklch(.78 .13 58) 20%,oklch(.5 .14 42) 44%,oklch(.83 .11 68) 66%,oklch(.38 .1 38));box-shadow:0 45px 90px -32px oklch(.22 .1 45/.82),0 10px 26px -14px oklch(.48 .14 50/.55)}
.holo-card[data-frame="pearl"] .holo-flipper{background:linear-gradient(135deg,oklch(.98 .025 330),oklch(.94 .045 210) 24%,white 46%,oklch(.95 .05 110) 68%,oklch(.97 .035 310));box-shadow:0 45px 90px -34px oklch(.38 .05 260/.48),0 0 24px oklch(.86 .08 220/.42)}
.holo-flip-toggle:checked + .holo-card .holo-flipper{transform:rotateY(180deg)}
.holo-face{position:absolute;inset:var(--frame-width);display:block;border-radius:calc(clamp(22px,5vw,32px) - var(--frame-width));overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;clip-path:inset(0 round calc(clamp(22px,5vw,32px) - var(--frame-width)))}
.holo-face--front{transform:translateZ(0)}
.holo-face--back{transform:rotateY(180deg) translateZ(0)}
.holo-surface{position:relative;display:grid;grid-template-rows:minmax(0,var(--photo-height,56%)) minmax(0,1fr);height:100%;overflow:hidden;border-radius:inherit;clip-path:inherit;background:radial-gradient(120% 85% at 28% 0%,white 0 18%,transparent 58%),linear-gradient(155deg,color-mix(in oklch,var(--theme-soft) 42%,white),var(--theme-soft));box-shadow:inset 0 0 0 1px oklch(.25 .03 345/.08)}
.holo-surface::before,.holo-back::before{position:absolute;pointer-events:none;content:"";opacity:.3}
.holo-surface::before{z-index:1;inset:var(--photo-height,56%) 0 0}
.holo-back::before{z-index:1;inset:0;opacity:.2}
.holo-card[data-pattern="rays"] .holo-surface::before,.holo-card[data-pattern="rays"] .holo-back::before{background:repeating-conic-gradient(from -12deg at 50% 0%,color-mix(in oklch,var(--accent) 30%,transparent) 0 8deg,transparent 8deg 18deg)}
.holo-card[data-pattern="grid"] .holo-surface::before,.holo-card[data-pattern="grid"] .holo-back::before{background-image:linear-gradient(color-mix(in oklch,var(--accent) 28%,transparent) 1px,transparent 1px),linear-gradient(90deg,color-mix(in oklch,var(--accent) 28%,transparent) 1px,transparent 1px);background-size:22px 22px}
.holo-card[data-pattern="sparkles"] .holo-surface::before,.holo-card[data-pattern="sparkles"] .holo-back::before{background-image:radial-gradient(circle,color-mix(in oklch,var(--accent) 60%,white) 0 1.5px,transparent 2px),radial-gradient(circle,color-mix(in oklch,var(--accent) 48%,transparent) 0 2px,transparent 2.5px);background-position:0 0,13px 17px;background-size:31px 37px,43px 47px}
.holo-card[data-pattern="waves"] .holo-surface::before,.holo-card[data-pattern="waves"] .holo-back::before{background:repeating-radial-gradient(ellipse at 50% 0%,transparent 0 15px,color-mix(in oklch,var(--accent) 32%,transparent) 16px 18px,transparent 19px 32px)}
.holo-card[data-pattern="stars"] .holo-surface::before,.holo-card[data-pattern="stars"] .holo-back::before{background-image:radial-gradient(circle,color-mix(in oklch,var(--accent) 70%,white) 0 1px,transparent 1.5px),radial-gradient(circle,color-mix(in oklch,var(--accent) 45%,transparent) 0 2px,transparent 2.5px),radial-gradient(circle,white 0 1px,transparent 1.5px);background-position:0 0,17px 11px,29px 31px;background-size:37px 43px,53px 61px,71px 79px}
.holo-photo-wrap{position:relative;margin:clamp(10px,3vw,16px);margin-bottom:0;overflow:hidden;border-radius:clamp(15px,3vw,21px);clip-path:inset(0 round clamp(15px,3vw,21px));background:linear-gradient(135deg,oklch(.87 .12 350),oklch(.85 .11 205));isolation:isolate}
.holo-photo-wrap.is-photo-editable{cursor:grab;touch-action:none}
.holo-photo-wrap.is-photo-editable:active{cursor:grabbing}
.holo-photo{width:100%;height:100%;display:block;object-fit:cover;object-position:var(--photo-x,50%) var(--photo-y,50%)}
.holo-copy{position:relative;z-index:4;display:flex;min-height:0;flex-direction:column;overflow-y:auto;overscroll-behavior:contain;padding:clamp(18px,5vw,30px)}
.holo-occasion{margin:0 0 8px;color:oklch(.43 .06 345);font-size:clamp(.58rem,2.6vw,var(--occasion-size,.86rem));font-weight:700;letter-spacing:.02em}
.holo-title{margin:0;color:var(--holo-ink);font-family:"Bricolage Grotesque",ui-rounded,system-ui,sans-serif;font-size:clamp(1.2rem,7vw,var(--title-size,3rem));font-weight:680;letter-spacing:-.035em;line-height:.97;text-wrap:balance;overflow-wrap:anywhere}
.holo-message{margin:clamp(10px,2.5vw,18px) 0 0;color:oklch(.29 .035 345);font-size:clamp(.68rem,3.4vw,var(--message-size,1.13rem));line-height:1.36;text-wrap:pretty;white-space:pre-wrap;overflow-wrap:anywhere}
.holo-signature{align-self:flex-end;max-width:82%;margin:auto 0 0;padding-top:10px;color:oklch(.38 .07 345);font-size:var(--signature-size,1rem);font-weight:700;text-align:right}
.holo-copy [contenteditable="true"]{border-radius:6px;outline:none;cursor:text;transition:background 150ms ease,box-shadow 150ms ease}
.holo-copy [contenteditable="true"]:hover{background:oklch(1 0 0/.58)}
.holo-copy [contenteditable="true"]:focus{background:white;box-shadow:0 0 0 3px color-mix(in oklch,var(--accent) 24%,transparent)}
.holo-copy [contenteditable="true"]:empty::before{color:oklch(.5 .025 345);content:attr(data-placeholder)}
.holo-chip{position:absolute;z-index:12;right:clamp(18px,5vw,28px);top:clamp(18px,5vw,28px);min-height:36px;display:inline-flex;align-items:center;padding:7px 11px;border:1px solid oklch(1 0 0/.65);border-radius:999px;background:oklch(.15 .02 345/.72);box-shadow:0 6px 18px oklch(.05 0 0/.18);color:white;font-size:.78rem;font-weight:700;text-decoration:none;backdrop-filter:blur(8px);-webkit-tap-highlight-color:transparent}
.holo-chip:focus-visible{outline:3px solid var(--holo-aqua);outline-offset:3px}
.holo-motion-button{position:absolute;z-index:13;left:50%;bottom:clamp(18px,5vw,28px);min-height:40px;padding:10px 16px;border:1px solid oklch(1 0 0/.7);border-radius:999px;background:oklch(.15 .02 345/.82);box-shadow:0 10px 28px oklch(.05 0 0/.28);color:white;font:inherit;font-size:.84rem;font-weight:750;cursor:pointer;transform:translateX(-50%);backdrop-filter:blur(8px);-webkit-tap-highlight-color:transparent}
.holo-motion-button:focus-visible{outline:3px solid var(--holo-aqua);outline-offset:3px}
.holo-motion-button[hidden]{display:none}
.holo-foil,.holo-lines,.holo-glare,.holo-photo-foil,.holo-sparkle{position:absolute;inset:0;z-index:5;pointer-events:none}
.holo-foil{background-image:var(--holo);background-size:260% 260%;background-position:var(--posx) var(--posy);mix-blend-mode:overlay;opacity:calc(.22 + var(--active)*.52);mask-image:radial-gradient(circle at var(--mx) var(--my),#000 0%,#0005 32%,transparent 62%)}
.holo-lines{background-image:repeating-linear-gradient(100deg,transparent 0 3px,white 3px 4px);background-size:200% 100%;background-position:var(--posx) 0;mix-blend-mode:overlay;opacity:calc(var(--active)*.24)}
.holo-glare{background:radial-gradient(circle at var(--mx) var(--my),white,transparent 43%);mix-blend-mode:soft-light;opacity:calc(var(--active)*.9)}
.holo-photo-foil{background-image:var(--holo);background-size:220% 220%;background-position:var(--posx) var(--posy);mix-blend-mode:color-dodge;opacity:calc(.1 + var(--active)*.45)}
.holo-sparkle{background-image:radial-gradient(circle at 20% 35%,white 0,transparent 1px),radial-gradient(circle at 68% 12%,oklch(.9 .08 220) 0,transparent 1px),radial-gradient(circle at 82% 74%,oklch(.94 .09 85) 0,transparent 1px);background-size:47px 61px,71px 53px,59px 79px;background-position:var(--posx) var(--posy),calc(100% - var(--posx)) var(--posy),var(--posx) calc(100% - var(--posy));mix-blend-mode:color-dodge;opacity:calc(.1 + var(--active)*.75)}
.holo-back{position:relative;display:grid;place-items:center;width:100%;height:100%;overflow:hidden;border-radius:inherit;clip-path:inherit;background:radial-gradient(circle at 50% 42%,var(--holo-back-a),var(--holo-back-b) 72%)}
.holo-back-logo{position:relative;z-index:4;color:white;font-family:"Bricolage Grotesque",ui-rounded,system-ui,sans-serif;font-size:clamp(2.4rem,11vw,4.6rem);font-weight:760;letter-spacing:-.055em}
.holo-back-logo span{color:var(--holo-aqua)}
.holo-back-foil,.holo-back-glare{position:absolute;inset:0;pointer-events:none}
.holo-back-foil{z-index:2;background-image:var(--holo);background-size:240% 240%;background-position:var(--posx) var(--posy);mix-blend-mode:color-dodge;opacity:calc(.25 + var(--active)*.55)}
.holo-back-glare{z-index:3;background:radial-gradient(circle at var(--mx) var(--my),oklch(1 0 0/.7),transparent 44%);mix-blend-mode:screen;opacity:calc(.16 + var(--active)*.65)}
.holo-card[data-template="confetti"] .holo-copy{background:radial-gradient(circle at 15% 20%,var(--accent) 0 3px,transparent 4px),radial-gradient(circle at 86% 36%,var(--holo-aqua) 0 2px,transparent 3px),radial-gradient(circle at 73% 80%,var(--holo-sun) 0 3px,transparent 4px);background-size:54px 62px,70px 66px,82px 74px}
.holo-card[data-template="keepsake"] .holo-surface{background:linear-gradient(160deg,white,oklch(.94 .018 345))}
.holo-card[data-template="keepsake"] .holo-photo-wrap{border-radius:clamp(15px,3vw,21px)}
.holo-card[data-template="aurora"] .holo-photo-wrap::after{content:"";position:absolute;inset:auto -15% -25% -15%;height:55%;background:radial-gradient(ellipse,var(--accent),transparent 68%);mix-blend-mode:screen;opacity:.5}
@media (pointer:coarse){.holo-foil,.holo-lines,.holo-glare,.holo-photo-foil,.holo-sparkle,.holo-back-foil,.holo-back-glare{mix-blend-mode:normal}.holo-lines{opacity:calc(var(--active)*.14)}.holo-photo-foil,.holo-back-foil{opacity:calc(.12 + var(--active)*.32)}}
@media (hover:none){.holo-photo-foil,.holo-sparkle,.holo-back-foil{animation:holo-idle 7s ease-in-out infinite}}
@keyframes holo-idle{0%,100%{background-position:35% 45%}50%{background-position:70% 58%}}
.holo-card[data-finishes~="frame"]{--frame-width:clamp(10px,2.9vw,15px)}
.holo-card[data-finishes~="frame"] .holo-flipper{background:radial-gradient(circle,oklch(.99 .05 95) 0 1.4px,oklch(.45 .1 65/.55) 2.1px,transparent 2.7px) 0 0/12px 12px round,var(--holo) var(--posx) var(--posy)/260% 260%,linear-gradient(135deg,oklch(.62 .13 74),oklch(.95 .11 92) 22%,oklch(.55 .11 66) 47%,oklch(.94 .11 90) 70%,oklch(.5 .1 62));background-blend-mode:normal,soft-light,normal}
.holo-card[data-finishes~="frame"] .holo-face{box-shadow:0 0 0 1.5px oklch(.97 .08 92),0 0 0 3px oklch(.42 .1 62/.7)}
.holo-snow{position:absolute;inset:0;z-index:3;overflow:hidden;pointer-events:none}
.holo-snow::before,.holo-snow::after{position:absolute;inset:calc(var(--fall)*-1) 0 0;content:"";background-size:var(--tile) var(--fall);animation:holo-snow 12s linear infinite}
.holo-snow::before{--tile:227px;--fall:240px;background-image:radial-gradient(circle at 23px 31px,white 0 2.6px,oklch(.78 .05 240/.4) 3.4px,transparent 4.2px),radial-gradient(circle at 97px 12px,white 0 1.7px,oklch(.78 .05 240/.4) 2.5px,transparent 3.3px),radial-gradient(circle at 171px 58px,white 0 3.2px,oklch(.78 .05 240/.4) 4px,transparent 4.8px),radial-gradient(circle at 58px 104px,white 0 1.9px,oklch(.78 .05 240/.4) 2.7px,transparent 3.5px),radial-gradient(circle at 139px 131px,white 0 2.4px,oklch(.78 .05 240/.4) 3.2px,transparent 4px),radial-gradient(circle at 208px 172px,white 0 1.6px,oklch(.78 .05 240/.4) 2.4px,transparent 3.2px),radial-gradient(circle at 34px 187px,white 0 3px,oklch(.78 .05 240/.4) 3.8px,transparent 4.6px),radial-gradient(circle at 104px 216px,white 0 2.1px,oklch(.78 .05 240/.4) 2.9px,transparent 3.7px)}
.holo-snow::after{--tile:131px;--fall:140px;background-image:radial-gradient(circle at 14px 19px,white 0 1.2px,oklch(.78 .05 240/.4) 2px,transparent 2.8px),radial-gradient(circle at 71px 52px,white 0 1.5px,oklch(.78 .05 240/.4) 2.3px,transparent 3.1px),radial-gradient(circle at 112px 9px,white 0 1px,oklch(.78 .05 240/.4) 1.8px,transparent 2.6px),radial-gradient(circle at 39px 88px,white 0 1.4px,oklch(.78 .05 240/.4) 2.2px,transparent 3px),radial-gradient(circle at 93px 117px,white 0 1.1px,oklch(.78 .05 240/.4) 1.9px,transparent 2.7px);animation-duration:11s;opacity:.85}
@keyframes holo-snow{to{transform:translateY(var(--fall))}}
@media (prefers-reduced-motion:reduce){.holo-snow::before,.holo-snow::after{animation:none}.holo-card{transform:none!important;will-change:auto}.holo-flipper{transition:none}.holo-photo-foil,.holo-sparkle,.holo-back-foil{animation:none}.holo-glare,.holo-lines,.holo-back-glare{display:none}}
`;

/**
 * The phone's own tilt, in card degrees [rx, ry]. The neutral is not the first reading but a
 * moving average of the last few seconds (time constant 3 s), so a new way of holding the phone
 * still becomes the new normal. A sudden jump (the screen turned, the phone went past upright and
 * its angles flipped) starts the neutral over instead of throwing the card. beta and gamma follow
 * the phone, not the screen: turned sideways, the axes turn with it. `m` is the caller's memory.
 */
export const MOTION_JS = String.raw`
  const motionTilt = (m, beta, gamma, turn, now) => {
    const wrap = (d, p) => (((d % p) + p * 1.5) % p) - p / 2;
    if (m.turn !== turn || Math.abs(wrap(beta - m.lastBeta, 360)) > 45 || Math.abs(wrap(gamma - m.lastGamma, 180)) > 45) {
      Object.assign(m, { beta, gamma, turn });
    } else {
      const k = 1 - Math.exp(-Math.min(.25, Math.max(0, now - m.at) / 1000) / 3);
      m.beta = wrap(m.beta + wrap(beta - m.beta, 360) * k, 360);
      m.gamma = wrap(m.gamma + wrap(gamma - m.gamma, 180) * k, 180);
    }
    Object.assign(m, { lastBeta: beta, lastGamma: gamma, at: now });
    const b = wrap(beta - m.beta, 360);
    const g = wrap(gamma - m.gamma, 180);
    const cos = Math.round(Math.cos(turn * Math.PI / 180));
    const sin = Math.round(Math.sin(turn * Math.PI / 180));
    return [-(cos * b - sin * g) * .45, (sin * b + cos * g) * .45];
  };`;

/** Cards from before azulejo get, to the byte, the script they always had (but the tilt fix). */
export const interactionScript = (azulejo: boolean) => {
  const only = (code: string) => (azulejo ? `\n${code}` : "");
  return String.raw`
(() => {
  const stage = document.querySelector(".holo-stage");
  const card = document.querySelector(".holo-card");
  const reveal = document.querySelector(".holo-reveal");
  const revealButton = document.querySelector(".holo-reveal-button");
  const publishedCard = document.querySelector(".holo-published-card");
  const copy = card?.querySelector(".holo-copy");${
    // Closed by the script that opens it: without scripts the card is open, and its words scroll.
    only('  publishedCard?.setAttribute("inert", "");\n  publishedCard?.setAttribute("aria-hidden", "true");')
  }
  if (!stage || !card) return;${MOTION_JS}
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const state = {
    rx: 0, ry: 0, tx: 0, ty: 0, active: false, raf: 0,
    dragging: false, moved: false, startX: 0, startY: 0,
    mrx: 0, mry: 0, frx: 0, fry: 0, motion: {}, orientationReceiving: false,
    orientationEnabled: false, orientationGranted: false, permissionBusy: false
  };
  let motionButton = null;
  const revealGesture = {
    dragging: false, opened: false, pointerId: null,
    startX: 0, startY: 0, dx: 0, dy: 0
  };

  const applyCopyScale = (scale) => {
    card.style.setProperty("--title-size", (3 * scale).toFixed(2) + "rem");
    card.style.setProperty("--message-size", (1.13 * scale).toFixed(2) + "rem");
    card.style.setProperty("--occasion-size", (.86 * scale).toFixed(2) + "rem");
    card.style.setProperty("--signature-size", scale.toFixed(2) + "rem");
  };
  const fitCopy = () => {
    if (!copy) return;
    let scale = 1;
    applyCopyScale(scale);
    void copy.offsetHeight;
    while (copy.scrollHeight > copy.clientHeight + 1 && scale > .55) {
      scale = Math.max(.55, scale - .03);
      applyCopyScale(scale);
      void copy.offsetHeight;
    }
  };

  const actions = document.querySelector(".card-actions");
  const sendEvent = (name) => {
    if (!actions) return;
    navigator.sendBeacon?.("/e", JSON.stringify({ name, path: location.pathname, from: "cartao" }));
  };
  actions?.addEventListener("click", (event) => {
    const name = event.target.closest("[data-event]")?.dataset.event;
    if (name) sendEvent(name);
  });

  const setViewport = () => {
    const height = window.innerHeight;
    const beside = matchMedia("(orientation: landscape) and (max-height: 520px)").matches;
    const reserved = actions && !beside ? actions.offsetHeight + 12 : 0;
    document.documentElement.style.setProperty("--app-height", height + "px");
    document.documentElement.style.setProperty(
      "--card-width",
      Math.max(220, Math.min(window.innerWidth - 24, (height - 24 - reserved) * 5 / 7, 560)) + "px"
    );
    requestAnimationFrame(fitCopy);
  };
  if (stage.classList.contains("holo-stage--standalone")) {
    setViewport();
    addEventListener("resize", setViewport);
    addEventListener("orientationchange", () => setTimeout(setViewport, 80));
  }

  const resetRevealDrag = () => {
    reveal?.style.setProperty("--reveal-top-drag", "0px");
    reveal?.style.setProperty("--reveal-bottom-drag", "0px");
    reveal?.style.setProperty("--reveal-copy-shift", "0px");
  };
  revealButton?.addEventListener("pointerdown", (event) => {
    if (revealGesture.opened) return;
    reveal?.classList.add("is-dragging");
    revealGesture.dragging = true;
    revealGesture.pointerId = event.pointerId;
    revealGesture.startX = event.clientX;
    revealGesture.startY = event.clientY;
    revealGesture.dx = 0;
    revealGesture.dy = 0;
    revealButton.setPointerCapture?.(event.pointerId);
  });
  reveal?.addEventListener("pointermove", (event) => {
    const box = reveal.getBoundingClientRect();
    reveal.style.setProperty("--reveal-x", ((event.clientX - box.left) / box.width * 100).toFixed(1) + "%");
    reveal.style.setProperty("--reveal-y", ((event.clientY - box.top) / box.height * 100).toFixed(1) + "%");
    if (!revealGesture.dragging || revealGesture.opened) return;
    revealGesture.dx = event.clientX - revealGesture.startX;
    revealGesture.dy = event.clientY - revealGesture.startY;
    const progress = Math.min(1, Math.abs(revealGesture.dx) / (box.width * .36));
    reveal.style.setProperty("--reveal-top-drag", (-progress * 12).toFixed(1) + "px");
    reveal.style.setProperty("--reveal-bottom-drag", (progress * 12).toFixed(1) + "px");
    reveal.style.setProperty("--reveal-copy-shift", (revealGesture.dx * .12).toFixed(1) + "px");
    event.preventDefault();
  });
  reveal?.addEventListener("pointerleave", () => {
    if (revealGesture.dragging) return;
    reveal.style.setProperty("--reveal-x", "50%");
    reveal.style.setProperty("--reveal-y", "42%");
  });

  const applyLight = (rx, ry) => {
    const x = Math.max(0, Math.min(100, 50 + (ry / 14) * 48));
    const y = Math.max(0, Math.min(100, 50 - (rx / 14) * 48));
    const strength = Math.min(1, (Math.abs(rx) + Math.abs(ry)) / 18);
    card.style.setProperty("--mx", x.toFixed(1) + "%");
    card.style.setProperty("--my", y.toFixed(1) + "%");
    card.style.setProperty("--posx", (20 + x * .6).toFixed(1) + "%");
    card.style.setProperty("--posy", (20 + y * .6).toFixed(1) + "%");
    card.style.setProperty("--active", Math.max(strength, state.active ? .35 : 0).toFixed(2));
  };

  const tick = () => {
    state.rx += (state.tx - state.rx) * .12;
    state.ry += (state.ty - state.ry) * .12;
    card.style.setProperty("--rx", state.rx.toFixed(3) + "deg");
    card.style.setProperty("--ry", state.ry.toFixed(3) + "deg");
    applyLight(state.rx, state.ry);
    if (Math.abs(state.tx-state.rx)>.02 || Math.abs(state.ty-state.ry)>.02) {
      state.raf=requestAnimationFrame(tick);
    } else {
      state.raf=0;
    }
  };
  const loop = () => { if (!state.raf) state.raf=requestAnimationFrame(tick); };
  const setTarget = (rx, ry, active = true) => {
    state.tx = Math.max(-14, Math.min(14, rx));
    state.ty = Math.max(-14, Math.min(14, ry));
    state.active = active;
    loop();
  };
  // The phone's tilt and the finger's add up: one never silences the other.
  const compose = () => setTarget(state.mrx + state.frx, state.mry + state.fry, state.dragging || state.orientationReceiving);

  stage.addEventListener("pointerdown", (event) => {
    if (reduceMotion || finePointer) return;
    state.dragging = true;
    state.moved = false;
    state.startX = event.clientX;
    state.startY = event.clientY;
    card.setPointerCapture?.(event.pointerId);
  });

  stage.addEventListener("pointermove", (event) => {
    if (reduceMotion) return;
    const box = card.getBoundingClientRect();
    if (finePointer && event.buttons === 0) {
      const x = (event.clientX-box.left)/box.width;
      const y = (event.clientY-box.top)/box.height;
      setTarget((.5-y)*28, (x-.5)*28);
      return;
    }
    if (state.dragging) {
      const dx = event.clientX - state.startX;
      const dy = event.clientY - state.startY;
      if (Math.hypot(dx, dy) > 7) state.moved = true;
      state.frx = (-dy / box.height) * 28;
      state.fry = (dx / box.width) * 28;
      compose();
    }
  });

  const endDrag = () => {
    if (!state.dragging) return;
    state.dragging = false;
    state.frx = state.fry = 0;
    compose();
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("pointerleave", () => {
    if (finePointer) setTarget(0, 0, false);
  });

  const onOrientation = (event) => {
    if (event.beta == null || event.gamma == null) return;
    const turn = screen.orientation?.angle ?? window.orientation ?? 0;
    [state.mrx, state.mry] = motionTilt(state.motion, event.beta, event.gamma, turn, event.timeStamp);
    state.orientationReceiving = true;
    compose();
  };

  const enableOrientation = () => {
    if (state.orientationEnabled || reduceMotion) return;
    state.orientationEnabled = true;
    state.orientationGranted = true;
    addEventListener("deviceorientation", onOrientation);
    motionButton?.setAttribute("hidden", "");
  };

  const needsOrientationPermission = () =>
    typeof window.DeviceOrientationEvent?.requestPermission === "function";

  const showMotionButton = () => {
    if (reduceMotion || !needsOrientationPermission() || state.orientationGranted || motionButton) return;${
      // Only for who can still say yes: a computer does not tilt, and a refusal is an answer.
      only("    if (finePointer || state.motionRefused) return;")
    }
    motionButton = document.createElement("button");
    motionButton.type = "button";
    motionButton.className = "holo-motion-button";
    motionButton.textContent = "Ativar movimento";${
      // Its own tap: the stage would hand the pointer to the card, and the card would turn.
      only('    motionButton.addEventListener("pointerdown", (event) => event.stopPropagation());')
    }
    motionButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      void requestOrientation();
    });
    stage.appendChild(motionButton);
  };

  const requestOrientation = async () => {
    if (reduceMotion || state.orientationGranted || state.permissionBusy || !window.DeviceOrientationEvent) {
      return state.orientationGranted;
    }
    state.permissionBusy = true;
    try {
      const Orientation = window.DeviceOrientationEvent;
      const Motion = window.DeviceMotionEvent;
      if (typeof Orientation.requestPermission === "function") {
        const orientationPermission = await Orientation.requestPermission();
        if (typeof Motion?.requestPermission === "function") {
          try { await Motion.requestPermission(); } catch {}
        }
        if (orientationPermission === "granted") {
          enableOrientation();
          return true;
        }${only("        state.motionRefused = true;\n        motionButton?.remove();")}
        showMotionButton();
        return false;
      }
      enableOrientation();
      return true;
    } catch {${only("      motionButton?.remove();")}
      showMotionButton();
      return false;
    } finally {
      state.permissionBusy = false;
    }
  };

  card.addEventListener("click", (event) => {
    if (state.moved) {
      event.preventDefault();
      state.moved = false;
      return;
    }
    void requestOrientation();
  });

  const openPublishedCard = () => {
    if (revealGesture.opened) return;
    revealGesture.opened = true;
    revealGesture.dragging = false;
    void requestOrientation().then((granted) => {
      if (!granted) showMotionButton();
    });
    publishedCard?.removeAttribute("inert");
    publishedCard?.removeAttribute("aria-hidden");
    publishedCard?.setAttribute("data-revealed", "true");
    revealButton?.setAttribute("disabled", "");
    reveal?.classList.add("is-opening");
    setTimeout(() => reveal?.setAttribute("hidden", ""), reduceMotion ? 0 : 1150);
    sendEvent("card_open"); // last: nothing here may keep the card from opening
  };

  const finishRevealSwipe = (event, cancelled = false) => {
    if (!revealGesture.dragging || revealGesture.opened) return;
    revealGesture.dragging = false;
    reveal?.classList.remove("is-dragging");
    if (revealGesture.pointerId != null) {
      revealButton?.releasePointerCapture?.(revealGesture.pointerId);
    }
    const box = reveal?.getBoundingClientRect();
    const enoughDistance = box ? Math.abs(revealGesture.dx) >= box.width * .32 : false;
    const horizontal = Math.abs(revealGesture.dx) > Math.abs(revealGesture.dy) * 1.15;
    if (!cancelled && enoughDistance && horizontal) {
      openPublishedCard();
    } else {
      resetRevealDrag();
    }
    event?.preventDefault?.();
  };
  revealButton?.addEventListener("pointerup", (event) => finishRevealSwipe(event));
  revealButton?.addEventListener("pointercancel", (event) => finishRevealSwipe(event, true));
  revealButton?.addEventListener("click", () => {
    if (revealGesture.opened) return;
    // A real tap should open even on phones; swipe already opens via pointerup.
    if (Math.hypot(revealGesture.dx, revealGesture.dy) > 12) return;
    openPublishedCard();
  });
  revealButton?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPublishedCard();
    }
  });
})();
`;
};

// Only on the page of a caixinha, which scrolls: the card, then the Pix, then the links.
// On a wide screen the card stays on the left. The width of the card leaves room for the
// copy button on a phone's first screen.
const CAIXINHA_STYLES = `
  html,body{height:auto;min-height:100%;overflow:visible;overscroll-behavior:auto}
  html:not(:has([data-revealed="true"])){overflow:hidden}
  .page{position:relative;height:auto;min-height:var(--app-height,100vh);overflow:clip;--card-width:min(100vw - 24px,560px,max(300px,(var(--app-height,100vh) - 170px)*5/7))}
  .page.page:has(.card-actions){grid-template:auto auto 1fr/minmax(0,1fr);align-items:start;justify-content:center;gap:14px}
  .holo-stage--standalone{touch-action:pan-y}
  .holo-copy{overscroll-behavior:auto}
  .pix-box{position:relative;z-index:1;display:grid;gap:12px;box-sizing:border-box;width:min(100%,420px);padding:18px;border-radius:22px;background:white;color:oklch(.19 .025 345);font-size:1.02rem;line-height:1.4;visibility:hidden}
  .holo-published-card[data-revealed="true"] ~ .pix-box{visibility:visible}
  .pix-box :is(h2,p,figure,ol){margin:0}
  .pix-box h2{font-size:1.35rem;line-height:1.1;letter-spacing:-.02em}
  .pix-copy{min-height:60px;padding:0 20px;border:0;border-radius:14px;background:#ffd84d;color:inherit;font:inherit;font-size:1.25rem;font-weight:750;cursor:pointer}
  .pix-copy:hover{background:oklch(.93 .13 95)}
  .pix-box :focus-visible{outline:3px solid oklch(.19 .025 345);outline-offset:3px}
  .pix-box ol{display:grid;gap:4px;padding-left:1.3em}
  .pix-payee{padding:12px 14px;border-radius:14px;background:oklch(.96 .035 88)}
  .pix-payee strong{display:block;font-size:1.15rem;overflow-wrap:anywhere}
  .pix-box .pix-status:empty{margin-top:-12px}
  .pix-code{box-sizing:border-box;width:100%;min-height:48px;padding:0 12px;border:1px solid oklch(.6 .03 345);border-radius:12px;background:white;color:inherit;font:inherit}
  .pix-code[hidden]{display:none}
  .pix-box figure{display:grid;justify-items:center;gap:4px;text-align:center}
  .pix-box svg{display:block;width:min(100%,236px);height:auto}
  .pix-box small{color:oklch(.42 .035 345);font-size:.9rem}
  @media (min-width:860px) and (min-height:521px){
    .page{--card-width:min(48vw,560px,max(300px,(var(--app-height,100vh) - 64px)*5/7))}
    .page.page:has(.card-actions){grid-template:auto auto/auto 400px;align-content:center;gap:16px 56px}
    .holo-published-card,.holo-reveal{grid-area:1/1/3/2;align-self:center}
    .pix-box,.card-actions{grid-column:2;width:100%}
    .pix-box svg{width:204px}
  }
`;

const CAIXINHA_SCRIPT = `
(() => {
  const button = document.querySelector(".pix-copy");
  const code = document.querySelector(".pix-code");
  const status = document.querySelector(".pix-status");
  button?.addEventListener("click", async () => {
    let copied = true;
    try {
      await navigator.clipboard.writeText(code.value);
    } catch {
      // Old browsers and some in-app ones: copy from the field, which stays visible.
      code.hidden = false;
      code.focus();
      code.select();
      copied = document.execCommand("copy");
    }
    button.textContent = copied ? "Pix copiado!" : "Copiar Pix";
    status.textContent = copied
      ? "Pix copiado. Agora abra o app do seu banco."
      : "Não deu para copiar sozinho. Segure o dedo no código abaixo e escolha Copiar.";
    if (copied) navigator.sendBeacon?.("/e", JSON.stringify({ name: "pix_copy", path: location.pathname, from: "cartao" }));
  });
})();
`;

// A cartão profissional opens straight to the card and its links, on a page that scrolls. No
// opening, no drift, no motion prompt on load: the card moves under a finger or a mouse, nods once
// on the first scroll, and follows the phone after a tap on it.
const PRO_STYLES = `
  html,body{height:auto;min-height:100%;overflow:visible;overscroll-behavior:auto}
  .page{position:relative;height:auto;min-height:100svh;overflow:clip;--card-width:min(100vw - 32px,380px)}
  .page.page:has(.card-actions){grid-template:auto auto auto/minmax(0,1fr);align-content:start;justify-items:center;gap:16px;padding-top:max(20px,env(safe-area-inset-top));padding-bottom:max(28px,env(safe-area-inset-bottom))}
  .holo-published-card{opacity:1;filter:none;transform:none}
  .holo-stage--standalone{touch-action:pan-y}
  .holo-stage--azulejo .azu-foil{animation:none}
  .card-actions{visibility:visible}
  .pro-links{position:relative;z-index:1;display:grid;gap:10px;width:min(100%,420px)}
  .pro-link{display:grid;grid-template-columns:48px minmax(0,1fr);align-items:center;gap:14px;min-height:68px;padding:10px 16px 10px 10px;box-sizing:border-box;background:var(--pale,white);color:var(--dark,#222);text-decoration:none;box-shadow:0 10px 24px -14px oklch(0 0 0/.6)}
  .pro-link:hover{background:var(--pop,#ffd84d)}
  .pro-link:focus-visible{outline:3px solid white;outline-offset:3px}
  .pro-link svg{width:48px;height:48px;padding:11px;box-sizing:border-box;background:var(--dark,#222);color:var(--pale,white);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .pro-link[data-kind="whatsapp"] svg{background:oklch(.62 .17 150);color:white}
  .pro-link strong{display:block;font-size:1.2rem;font-weight:850;line-height:1.1;letter-spacing:-.02em}
  .pro-link small{display:block;margin-top:2px;font-size:.98rem;line-height:1.25;overflow-wrap:anywhere}
  @media (min-width:860px) and (min-height:521px){
    .page{--card-width:min(44vw,460px,max(300px,(100svh - 64px)*5/7))}
    .page.page:has(.card-actions){grid-template:1fr auto auto 1fr/auto 400px;align-content:stretch;justify-content:center;gap:16px 56px;min-height:100svh}
    .holo-published-card{grid-area:1/1/5/2;align-self:center}
    .pro-links{grid-area:2/2;width:100%}
    .card-actions{grid-area:3/2;width:100%}
  }
`;

const PRO_SCRIPT = String.raw`
(() => {
  const stage = document.querySelector(".holo-stage");
  const card = document.querySelector(".holo-card");
  document.addEventListener("click", (event) => {
    const target = event.target.closest?.("[data-event]");
    if (!target) return;
    const kind = target.dataset.kind;
    navigator.sendBeacon?.("/e", JSON.stringify({ name: target.dataset.event, path: location.pathname, from: "cartao", ...(kind && { kind }) }));
  });
  if (!stage || !card || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const state = { rx: 0, ry: 0, tx: 0, ty: 0, mrx: 0, mry: 0, frx: 0, fry: 0, motion: {}, raf: 0, start: null, moved: false };${MOTION_JS}
  const set = (name, value) => card.style.setProperty(name, value);
  const tick = () => {
    state.rx += (state.tx - state.rx) * .14;
    state.ry += (state.ty - state.ry) * .14;
    const x = 50 + state.ry / 14 * 48;
    const y = 50 - state.rx / 14 * 48;
    set("--rx", state.rx.toFixed(3) + "deg");
    set("--ry", state.ry.toFixed(3) + "deg");
    set("--mx", x.toFixed(1) + "%");
    set("--my", y.toFixed(1) + "%");
    set("--posx", (20 + x * .6).toFixed(1) + "%");
    set("--posy", (20 + y * .6).toFixed(1) + "%");
    set("--active", Math.min(1, (Math.abs(state.rx) + Math.abs(state.ry)) / 18).toFixed(2));
    state.raf = Math.abs(state.tx - state.rx) + Math.abs(state.ty - state.ry) > .04 ? requestAnimationFrame(tick) : 0;
  };
  const aim = (rx, ry) => {
    state.tx = Math.max(-14, Math.min(14, rx));
    state.ty = Math.max(-14, Math.min(14, ry));
    if (!state.raf) state.raf = requestAnimationFrame(tick);
  };
  // The phone's tilt and the finger's add up: one never silences the other.
  const compose = () => aim(state.mrx + state.frx, state.mry + state.fry);
  const nudges = [];
  const stopNudge = () => nudges.splice(0).forEach(clearTimeout);
  stage.addEventListener("pointerdown", (event) => {
    stopNudge();
    state.mouse = event.pointerType === "mouse";
    if (state.mouse) return;
    state.start = { x: event.clientX, y: event.clientY };
    state.moved = false;
  });
  stage.addEventListener("pointermove", (event) => {
    const box = card.getBoundingClientRect();
    if (event.pointerType === "mouse") {
      aim((.5 - (event.clientY - box.top) / box.height) * 28, ((event.clientX - box.left) / box.width - .5) * 28);
      return;
    }
    if (!state.start) return;
    const dx = event.clientX - state.start.x;
    const dy = event.clientY - state.start.y;
    if (Math.hypot(dx, dy) > 7) state.moved = true;
    state.frx = (-dy / box.height) * 28;
    state.fry = (dx / box.width) * 28;
    compose();
  });
  const end = () => {
    state.start = null;
    state.frx = state.fry = 0;
    compose();
  };
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) stage.addEventListener(type, end);
  // The first scroll with the card in sight tilts it one way, then the other: it shows that it moves.
  const nudge = () => {
    const box = card.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    removeEventListener("scroll", nudge);
    removeEventListener("wheel", nudge);
    if (state.start || state.tilting || stage.matches(":hover")) return;
    aim(-2, 8);
    nudges.push(setTimeout(() => aim(2, -7), 300), setTimeout(() => aim(0, 0), 650));
  };
  addEventListener("scroll", nudge, { passive: true });
  addEventListener("wheel", nudge, { passive: true });
  // A tap on the card asks for the motion sensors (iPhone) or starts them (Android), then the
  // phone itself tilts the card.
  const tilt = (event) => {
    if (event.beta == null || event.gamma == null) return;
    const turn = screen.orientation?.angle ?? window.orientation ?? 0;
    [state.mrx, state.mry] = motionTilt(state.motion, event.beta, event.gamma, turn, event.timeStamp);
    state.tilting = true;
    compose();
  };
  const askMotion = async () => {
    const Orientation = window.DeviceOrientationEvent;
    if (state.asked || state.mouse || !Orientation) return;
    state.asked = true;
    if (typeof Orientation.requestPermission !== "function") return addEventListener("deviceorientation", tilt);
    // "error" is iOS refusing the call itself (no gesture, say), not the person saying no.
    let result = "error";
    try {
      result = await Orientation.requestPermission();
      try { await window.DeviceMotionEvent?.requestPermission?.(); } catch {}
    } catch {}
    navigator.sendBeacon?.("/e", JSON.stringify({ name: "motion_permission", path: location.pathname, from: "cartao", result }));
    if (result === "granted") addEventListener("deviceorientation", tilt);
  };
  // A drag is not a tap: the card only turns over when it did not move.
  card.addEventListener("click", (event) => {
    if (!state.moved) return void (event.target.closest("a,button") || askMotion());
    event.preventDefault();
    state.moved = false;
  });
})();
`;

// Only on a cartão profissional with its own Pix or a list of services, so older ones stay as
// they were. The buttons, the Pix and the share links form one column beside the card; the
// list goes to its right on a wide screen and under the contacts on a phone.
const PRO_MORE_STYLES = `
  .pro-side{display:contents}
  .pro-side>.pro-links{order:1}
  .pro-services{order:2}
  .pro-pix{order:3}
  .pro-side>.card-actions{order:4}
  .pro-services,.pro-pix{position:relative;z-index:1;box-sizing:border-box;width:min(100%,420px);background:var(--pale,white);color:var(--dark,#222);box-shadow:0 10px 24px -14px oklch(0 0 0/.6)}
  .pro-services :is(h2,ul,p,figure),.pro-pix :is(h2,p,figure){margin:0}
  .pro-services{display:grid}
  .pro-services section{padding:16px 18px 18px}
  .pro-services section+section{border-top:1px solid var(--dark,#222)}
  .pro-services h2,.pro-pix h2{font-size:1.3rem;font-weight:850;line-height:1.1;letter-spacing:-.03em}
  .pro-services ul{display:grid;gap:6px;margin-top:10px;padding-left:1.15em;font-size:1.02rem;line-height:1.35}
  .pro-services li{overflow-wrap:anywhere}
  .pro-services li::marker{color:var(--mid,currentColor)}
  .pro-pix{display:grid;gap:12px;padding:18px;font-size:1.02rem;line-height:1.4}
  .pro-pix .pix-copy{min-height:60px;padding:0 20px;border:0;background:var(--pop,#ffd84d);color:inherit;font:inherit;font-size:1.2rem;font-weight:850;letter-spacing:-.02em;cursor:pointer}
  .pro-pix .pix-copy:hover{background:white}
  .pro-pix :focus-visible{outline:3px solid var(--dark,#222);outline-offset:3px}
  .pro-pix .pix-status:empty{display:none}
  .pro-pix .pix-code{box-sizing:border-box;width:100%;min-height:48px;padding:0 12px;border:1px solid var(--dark,#222);background:white;color:inherit;font:inherit}
  .pro-pix .pix-code[hidden]{display:none}
  .pro-pix .pix-payee strong{overflow-wrap:anywhere}
  .pro-pix figure{display:grid;justify-items:center;gap:6px;padding:12px;background:white;text-align:center;font-size:.92rem}
  .pro-pix svg{display:block;width:min(100%,220px);height:auto}
  /* On a phone the code is copied, not scanned: the button first, the QR after it. */
  .pro-pix figure{order:1}
  @media (min-width:860px) and (min-height:521px){
    .pro-pix figure{order:0}
    .page.page:has(.pro-side){grid-template:1fr auto auto 1fr/auto 400px}
    .holo-published-card{grid-area:1/1/5/2}
    .pro-side{display:grid;grid-area:2/2;gap:16px}
    .pro-side>*{grid-area:auto;width:100%}
    .pro-services{grid-area:3/2;width:100%}
  }
  @media (min-width:1200px) and (min-height:521px){
    .page{--card-width:min(30vw,440px,max(300px,(100svh - 64px)*5/7))}
    .page.page:has(.pro-side){grid-template:1fr auto 1fr/auto 360px 340px;gap:16px 48px}
    .holo-published-card{grid-area:1/1/4/2}
    .pro-side{grid-area:2/2}
    .pro-services{grid-area:1/3/4/4;align-self:center}
  }
`;

/** The professional's own Pix: no amount, the payer chooses it. Nothing here is a caixinha. */
function renderProPix(pix: NonNullable<CardManifest["proPix"]>): string {
  const code = brCode(pix);
  return `
      <section class="pro-pix" aria-labelledby="pro-pix-title">
        <h2 id="pro-pix-title">Pagar com Pix</h2>
        <figure>
          ${renderSVG(code, { ecc: "M", border: 4, pixelSize: 1 }).replace("<svg ", '<svg role="img" aria-label="QR code do Pix" shape-rendering="crispEdges" ')}
          <figcaption>Aponte a câmera do app do banco.</figcaption>
        </figure>
        <button class="pix-copy" type="button" data-event="link_click" data-kind="pix">Copiar Pix copia e cola</button>
        <p class="pix-status" role="status"></p>
        <input class="pix-code" readonly hidden aria-label="Código do Pix copia e cola" value="${escapeHtml(code)}" />
        <p class="pix-payee">O banco deve mostrar: <strong>${escapeHtml(pix.name)}</strong>. Apareceu outro nome? Não pague.</p>
      </section>`;
}

function renderServices(services: NonNullable<CardManifest["services"]>): string {
  const groups = services.map(
    ({ title, items }) => `
      <section>
        <h2>${escapeHtml(title)}</h2>
        <ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </section>`,
  );
  return `
    <div class="pro-services">${groups.join("")}
    </div>`;
}

const LINK_ICONS: Record<CardLink["kind"], string> = {
  whatsapp: '<path d="M4 20l1.4-4.3A8 8 0 1 1 8.4 18.7Z"/><path d="M9 9.5c.5 2.5 2.5 4.5 5 5"/>',
  telefone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
  site: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  endereco: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
};

/** Every href is built from a value the schema already read with readLink, and escaped again here. */
function renderLinks(links: CardLink[]): string {
  if (!links.length) return "";
  const items = links.map((link) => {
    const outside = link.kind !== "telefone" && link.kind !== "email";
    return `
      <a class="pro-link" data-event="link_click" data-kind="${link.kind}" href="${escapeHtml(linkHref(link))}"${outside ? ' target="_blank" rel="noopener"' : ""}>
        <svg viewBox="0 0 24 24" aria-hidden="true">${LINK_ICONS[link.kind]}</svg>
        <span><strong>${LINK_LABELS[link.kind]}</strong><small>${escapeHtml(linkDetail(link))}</small></span>
      </a>`;
  });
  return `
    <nav class="pro-links" aria-label="Contatos">${items.join("")}
    </nav>`;
}

/** Where the payer gets the Pix. The code goes nowhere else: not in the tags, nor in the share text. */
function renderPixBox(pix: NonNullable<CardManifest["pix"]>): string {
  const code = brCode(pix);
  return `
    <section class="pix-box" aria-labelledby="pix-title">
      <h2 id="pix-title">Quer deixar uma caixinha?</h2>
      <button class="pix-copy" type="button">Copiar Pix</button>
      <p class="pix-status" role="status"></p>
      <input class="pix-code" readonly hidden aria-label="Código do Pix copia e cola" value="${escapeHtml(code)}" />
      <ol>
        <li>No app do seu banco, abra o <b>Pix Copia e Cola</b>.</li>
        <li>Cole o código e escolha o valor.</li>
      </ol>
      <p class="pix-payee">O banco deve mostrar este nome: <strong>${escapeHtml(pix.name)}</strong> Apareceu outro? Não pague e fale direto com a pessoa.</p>
      <figure>
        ${renderSVG(code, { ecc: "M", border: 4, pixelSize: 1 }).replace("<svg ", '<svg role="img" aria-label="QR code do Pix" shape-rendering="crispEdges" ')}
        <figcaption>Em outra tela? Aponte a câmera do app do banco.</figcaption>
      </figure>
      <small>O Pix vai direto para quem recebe. O holocard não fica com nada e não confere quem fez o cartão.</small>
    </section>`;
}

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "meu-holocard";
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return entities[character] ?? character;
  });
}

/** Opens WhatsApp on the contact list with the message ready to send. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function parseManifest(value: unknown): CardManifest {
  return CardManifestSchema.parse(value);
}

export function renderCardMarkup(
  manifestInput: CardManifest,
  photoUrl: string,
  productUrl = "/",
  paid = false,
): string {
  const manifest = parseManifest(manifestInput);
  const finishes = paid ? (manifest.finishes ?? []) : [];
  if (manifest.template === "azulejo") return renderAzulejo(manifest, photoUrl, productUrl, paid, finishes);
  return `<div class="holo-stage holo-stage--standalone">
  <input class="holo-flip-toggle" id="holo-flip" type="checkbox" aria-label="Virar o cartão" />
  <label class="holo-card" for="holo-flip" data-template="${manifest.template}" data-accent="${manifest.accent}" data-frame="${manifest.frame}" data-pattern="${manifest.pattern}"${finishes.length ? ` data-finishes="${finishes.join(" ")}"` : ""} style="--photo-height:${manifest.photoHeight}%;--photo-x:${manifest.photoPositionX}%;--photo-y:${manifest.photoPositionY}%;--custom-color:${manifest.customColor}">
    <span class="holo-flipper">
      <span class="holo-face holo-face--front">
        <span class="holo-surface">
          <span class="holo-photo-wrap">
            <img class="holo-photo" src="${escapeHtml(photoUrl)}" alt="" />
            <span class="holo-photo-foil" aria-hidden="true"></span>
            <span class="holo-sparkle" aria-hidden="true"></span>
          </span>
          <span class="holo-copy">
            <span class="holo-occasion">${escapeHtml(manifest.occasion)}</span>
            <span class="holo-title">${escapeHtml(manifest.title)}</span>
            <span class="holo-message">${escapeHtml(manifest.message)}</span>
            ${manifest.signature ? `<span class="holo-signature">${escapeHtml(manifest.signature)}</span>` : ""}
          </span>
          ${finishes.includes("snow") ? `<span class="holo-snow" aria-hidden="true"></span>` : ""}
          <span class="holo-foil" aria-hidden="true"></span>
          <span class="holo-lines" aria-hidden="true"></span>
          <span class="holo-glare" aria-hidden="true"></span>
        </span>
      </span>
      <span class="holo-face holo-face--back">
        <span class="holo-back">
          <span class="holo-back-foil" aria-hidden="true"></span>
          <span class="holo-back-glare" aria-hidden="true"></span>
          <span class="holo-back-logo">${paid ? "" : "holocard "}<span>✦</span></span>
        </span>
      </span>
    </span>
  </label>
  ${
    paid
      ? ""
      : `<a class="holo-chip" href="${escapeHtml(productUrl)}" aria-label="Abrir a página do Holocard">
    holocard ✦
  </a>`
  }
</div>`;
}

/** Same markup as HoloCard.tsx. */
function renderAzulejo(
  manifest: CardManifest,
  photoUrl: string,
  productUrl: string,
  paid: boolean,
  finishes: string[],
): string {
  const { left, right } = azulejoStrips(manifest, !paid);
  const rows = photoRows(manifest);
  const colors = Object.entries(azulejoVars(manifest)).map(([name, value]) => `${name}:${value}`).join(";");
  return `<div class="holo-stage holo-stage--azulejo holo-stage--standalone">
  <input class="holo-flip-toggle" id="holo-flip" type="checkbox" aria-label="Virar o cartão" />
  <label class="holo-card" for="holo-flip" data-template="azulejo" data-accent="${manifest.accent}"${finishes.length ? ` data-finishes="${finishes.join(" ")}"` : ""} data-rows="${askedRows(manifest)}" style="--rows:${rows};--photo-x:${manifest.photoPositionX}%;--photo-y:${manifest.photoPositionY}%;${colors}">
    <span class="holo-flipper">
      <span class="holo-face holo-face--front${finishes.includes("frame") ? " azu-foil" : ""}">
        <span class="azu">
          <span class="azu-left azu-foil" aria-hidden="true">${left}</span>
          <span class="azu-photo"><img class="holo-photo" src="${escapeHtml(photoUrl)}" alt="" /></span>
          <span class="azu-right azu-foil" aria-hidden="true">${right}</span>
          ${finishes.includes("snow") ? `<span class="holo-snow" aria-hidden="true"></span>` : ""}
          <span class="azu-copy">
            ${showsOccasion(manifest) ? `<span class="azu-occasion">${escapeHtml(manifest.occasion)}</span>` : ""}
            <span class="azu-title">${escapeHtml(manifest.title)}</span>
            <span class="azu-message">${escapeHtml(manifest.message)}</span>
            ${manifest.signature ? `<span class="azu-signature">${escapeHtml(manifest.signature)}</span>` : ""}
          </span>
          <span class="azu-glare" aria-hidden="true"></span>
          ${paid ? "" : `<a class="holo-chip" href="${escapeHtml(productUrl)}" aria-label="holocard, abrir o site">holocard</a>`}
        </span>
      </span>
      <span class="holo-face holo-face--back">
        <span class="azu azu-foil"><span class="azu-cover"></span><span class="azu-back-mark${paid ? " is-paid" : ""}">${paid ? "✦" : "holocard ✦"}</span></span>
      </span>
    </span>
  </label>
</div>`;
}

// On top of the page every card has: the colors of the theme, the closed card as a wall of
// tiles, square corners. Only on the page of an azulejo card.
const AZULEJO_PAGE_STYLES = `
  html{background:var(--deep)}
  body[data-template="azulejo"]{background:var(--wall) center top/min(720px,170vw),var(--deep);font-family:${FONT_STACK};font-weight:450;color-scheme:light}
  .holo-reveal,.holo-reveal-button{border-radius:0}
  .holo-reveal{filter:drop-shadow(0 26px 30px oklch(0 0 0/.45))}
  .holo-reveal-button{border-radius:calc(var(--card-width,500px)*.024);box-shadow:none;overflow:hidden}
  .holo-reveal.is-opening .holo-reveal-button{overflow:visible}
  .holo-reveal-half{border-radius:0;background:var(--dark)}
  .holo-reveal-half::before{--x:var(--reveal-x);background:linear-gradient(112deg,transparent 41%,oklch(1 0 0/.95) 50%,transparent 59%) calc(100% - var(--x)) 0/330% 100%,repeating-linear-gradient(115deg,oklch(.5 .12 290/.22) 0 2%,transparent 6% 10%,oklch(1 0 0/.5) 12%,transparent 15% 19%,oklch(.5 .12 290/.22) 21%),repeating-linear-gradient(162deg,oklch(.8 .19 350) 0,oklch(.86 .16 50) 45px,oklch(.93 .17 102) 90px,oklch(.87 .19 150) 135px,oklch(.84 .14 205) 180px,oklch(.73 .17 280) 230px,oklch(.75 .21 325) 280px,oklch(.8 .19 350) 320px) 0 var(--x)/100% 1700px;background-blend-mode:normal}
  .holo-reveal-half::after{background:linear-gradient(var(--pale),var(--pale)) center/100% 42.9% no-repeat,var(--cover) center/100% 100%;mix-blend-mode:normal;opacity:1;animation:none}
  .holo-reveal.is-opening .holo-reveal-half--top{animation-name:azu-open-top}
  .holo-reveal.is-opening .holo-reveal-half--bottom{animation-name:azu-open-bottom}
  @keyframes azu-open-top{0%{transform:translateY(var(--reveal-top-drag,0))}18%{transform:translateY(-2%)}100%{transform:translateY(-230%)}}
  @keyframes azu-open-bottom{0%{transform:translateY(var(--reveal-bottom-drag,0))}18%{transform:translateY(2%)}100%{transform:translateY(230%)}}
  .holo-reveal-line{left:0;width:100%;height:2px;margin-top:-1px;background:var(--dark);box-shadow:none}
  .holo-reveal-line::after{width:calc(var(--card-width,500px)*.11);height:calc(var(--card-width,500px)*.11);background:var(--dark);filter:none}
  .holo-reveal-copy{color:var(--dark);text-shadow:none}
  .holo-reveal-copy strong{right:5%;bottom:54.5%;left:5%;font-family:inherit;font-size:calc(var(--card-width,500px)*.104);font-weight:880;font-stretch:100%;letter-spacing:-.05em;line-height:.92}
  .holo-reveal-copy small{top:57.5%;right:5%;left:5%;font-size:max(.95rem,calc(var(--card-width,500px)*.04));font-weight:650}
  .card-actions{gap:4px 8px}
  .card-actions a{padding:0 10px;background:var(--deep)}
  .card-actions .card-action-whatsapp{border-radius:0;min-height:56px;background:oklch(.8 .19 150);font-weight:850;font-stretch:112%;letter-spacing:-.02em}
  .card-actions .card-action-whatsapp:hover{background:oklch(.86 .17 150)}
  .card-actions .card-action-quiet{color:white}
  .holo-motion-button{top:3%;right:3%;bottom:auto;left:auto;transform:none;border:0;border-radius:0;background:var(--pop);color:var(--dark);box-shadow:none;backdrop-filter:none;font-weight:800;min-height:44px}
  .holo-motion-button:focus-visible{outline-color:white}
`;

const AZULEJO_CAIXINHA_STYLES = `
  @media (min-width:860px) and (min-height:521px) and (scripting:enabled){
    .page:has(.holo-reveal:not(.is-opening)){translate:228px 0}
    .page{transition:translate 900ms cubic-bezier(.65,0,.35,1)}
  }
  @media (prefers-reduced-motion:reduce){.page{transition:none}}
  .pix-box{border-radius:0;color:var(--dark)}
  .pix-box h2{font-weight:850;letter-spacing:-.04em}
  .pix-copy{border-radius:0;background:var(--pop);font-weight:850;font-stretch:112%;letter-spacing:-.02em}
  .pix-copy:hover{background:var(--pale)}
  .pix-payee{border-radius:0;background:var(--pale)}
  .pix-code{border-radius:0;border-color:var(--dark)}
  .pix-box small{color:inherit}
  .pix-box :focus-visible{outline-color:var(--dark)}
`;

interface RenderDocumentOptions {
  photoUrl: string;
  canonicalUrl?: string;
  socialImageUrl?: string;
  productUrl?: string;
  /** No seal, and the paid finishes show. */
  paid?: boolean;
  /** Hosted cards only: the links under the card. */
  actions?: { createUrl: string; reportUrl: string };
  /** For a file that travels alone: the latin font as a data URL. Hosted cards use the site's. */
  fontUrl?: string;
}

export function renderCardDocument(
  manifestInput: CardManifest,
  options: RenderDocumentOptions,
): string {
  const manifest = parseManifest(manifestInput);
  const canonicalUrl = options.canonicalUrl ?? "";
  const socialImageUrl = options.socialImageUrl ?? options.photoUrl;
  const productUrl = options.productUrl ?? "/";
  const assetOrigin = productUrl.replace(/\/$/, "");
  const { pix, links, proPix, services } = manifest;
  // A pro card with neither keeps the page it was published with.
  const proMore = Boolean(links && (proPix || services?.length));
  const azulejo = manifest.template === "azulejo";
  const title = pix
    ? `Caixinha: ${manifest.title}`
    : links
      ? `${manifest.title} · ${manifest.occasion}`
      : `${manifest.title} · Holocard`;
  const shareText = pix
    ? caixinhaShareText(manifest.title, canonicalUrl)
    : links
      ? proShareText(manifest.title, manifest.occasion, canonicalUrl)
      : `Olha este cartão: mexe o celular que ele brilha ✨ ${canonicalUrl}`;
  const actionsHtml = options.actions
    ? `
    <nav class="card-actions" aria-label="Opções do cartão">
      <a class="card-action-whatsapp" data-event="share_whatsapp" href="${escapeHtml(whatsappUrl(shareText))}" target="_blank" rel="noopener">Mandar no WhatsApp</a>
      <a data-event="card_cta_click" href="${escapeHtml(options.actions.createUrl)}">${pix ? "Fazer a minha caixinha" : links ? "Fazer o meu cartão profissional" : "Fazer um para a minha família"}</a>
      <a class="card-action-quiet" data-event="report_click" href="${escapeHtml(options.actions.reportUrl)}">Denunciar</a>
    </nav>`
    : "";
  const description = manifest.message.replace(/\s+/g, " ").slice(0, 180);
  const structuredData = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: manifest.title,
    description,
    inLanguage: manifest.locale,
    url: canonicalUrl || undefined,
    image: socialImageUrl,
  }).replace(/</g, "\\u003c");

  const vars = azulejo
    ? Object.entries({
        ...azulejoVars(manifest),
        ...azulejoPatterns(manifest),
      }).map(([name, value]) => `${name}:${value}`).join(";")
    : "";
  const fontUrl = options.fontUrl ?? `${assetOrigin}${FONT_PATH}`;

  return `<!doctype html>
<html lang="${escapeHtml(manifest.locale)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
  <link rel="icon" href="${escapeHtml(`${assetOrigin}/favicon.svg`)}" type="image/svg+xml" />
  <link rel="mask-icon" href="${escapeHtml(`${assetOrigin}/favicon.svg`)}" color="#e72e83" />
  <link rel="apple-touch-icon" href="${escapeHtml(`${assetOrigin}/apple-touch-icon.png`)}" />
  <link rel="manifest" href="${escapeHtml(`${assetOrigin}/site.webmanifest`)}" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta name="theme-color" content="${azulejo ? azulejoColors(manifest).deep : manifest.accent === "natal" ? "#06241a" : "#2b1521"}" />${
    azulejo && !options.fontUrl
      ? `
  <link rel="preload" href="${escapeHtml(fontUrl)}" as="font" type="font/woff2" crossorigin />`
      : ""
  }
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(socialImageUrl)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:locale" content="${escapeHtml(manifest.locale.replace("-", "_"))}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(socialImageUrl)}" />
  ${canonicalUrl ? `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" /><meta property="og:url" content="${escapeHtml(canonicalUrl)}" />` : ""}
  <script type="application/ld+json">${structuredData}</script>
  <style>${CARD_STYLES}
  html,body{margin:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none}
  body{--reveal-a:oklch(.4 .17 353);--reveal-b:oklch(.13 .025 345);margin:0;font-family:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:radial-gradient(circle at 18% 12%,oklch(.49 .19 353),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.45 .12 204),transparent 38%),oklch(.13 .025 345)}
  body[data-accent="aqua"]{--reveal-a:oklch(.43 .14 205);--reveal-b:oklch(.13 .03 220);background:radial-gradient(circle at 18% 12%,oklch(.5 .13 205),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.44 .14 255),transparent 38%),oklch(.13 .03 220)}
  body[data-accent="sun"]{--reveal-a:oklch(.5 .15 76);--reveal-b:oklch(.15 .035 65);background:radial-gradient(circle at 18% 12%,oklch(.56 .14 76),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.46 .14 25),transparent 38%),oklch(.14 .035 65)}
  body[data-accent="violet"]{--reveal-a:oklch(.43 .17 305);--reveal-b:oklch(.13 .03 310);background:radial-gradient(circle at 18% 12%,oklch(.49 .17 305),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.43 .14 265),transparent 38%),oklch(.13 .03 310)}
  body[data-accent="mint"]{--reveal-a:oklch(.43 .12 160);--reveal-b:oklch(.13 .03 175);background:radial-gradient(circle at 18% 12%,oklch(.48 .12 160),transparent 34%),radial-gradient(circle at 82% 82%,oklch(.42 .11 200),transparent 38%),oklch(.13 .03 175)}
  body[data-accent="natal"]{--reveal-a:oklch(.5 .19 27);--reveal-b:oklch(.22 .07 155);background:radial-gradient(circle at 18% 12%,oklch(.5 .19 27),transparent 36%),radial-gradient(circle at 84% 84%,oklch(.6 .13 82),transparent 34%),oklch(.22 .07 155)}
  body[data-accent="custom"]{--reveal-a:color-mix(in oklch,var(--custom-color) 58%,black);--reveal-b:color-mix(in oklch,var(--custom-color) 16%,black);background:radial-gradient(circle at 18% 12%,color-mix(in oklch,var(--custom-color) 72%,white),transparent 34%),radial-gradient(circle at 82% 82%,color-mix(in oklch,var(--custom-color) 54%,black),transparent 38%),color-mix(in oklch,var(--custom-color) 14%,black)}
  .page{position:fixed;inset:0;box-sizing:border-box;display:grid;place-items:center;width:100%;height:var(--app-height,100svh);overflow:hidden;padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
  .page:has(.card-actions){grid-template:minmax(0,1fr) auto/minmax(0,1fr);gap:12px}
  .card-actions{position:relative;z-index:1;display:flex;flex-wrap:wrap;justify-content:center;gap:4px 20px;width:min(100%,400px);visibility:hidden}
  .holo-published-card[data-revealed="true"] ~ .card-actions{visibility:visible}
  .card-actions a{display:inline-flex;align-items:center;min-height:44px;color:white;font-size:.95rem;font-weight:700;text-underline-offset:4px}
  .card-actions a:focus-visible{outline:3px solid white;outline-offset:3px}
  .card-actions .card-action-whatsapp{flex:1 0 100%;justify-content:center;min-height:50px;border-radius:14px;color:oklch(.2 .05 155);background:oklch(.8 .19 150);font-size:1.05rem;text-decoration:none}
  .card-actions .card-action-quiet{color:oklch(1 0 0/.82);font-size:.85rem;font-weight:400}
  @media (orientation:portrait) and (max-height:520px){.card-actions{gap:0 12px}.card-actions .card-action-whatsapp{min-height:44px}.card-actions a{font-size:.8rem}.card-actions .card-action-quiet{font-size:.75rem}}
  @media (orientation:portrait) and (max-width:340px){.holo-card{--photo-height:42%!important}.holo-copy{padding:10px 14px}.holo-occasion{margin-bottom:3px}.holo-title{font-size:1.15rem}.holo-message{margin-top:6px;line-height:1.25}.holo-signature{padding-top:4px;font-size:.8rem}}
  @media (orientation:landscape) and (max-height:520px){.page:has(.card-actions){grid-template:minmax(0,1fr)/auto minmax(0,220px);justify-content:center;gap:24px}}
  .holo-published-card,.holo-reveal{grid-area:1/1}
  .holo-published-card{display:grid;place-items:center;opacity:0;filter:blur(12px);transform:scale(.92)}
  .holo-published-card[data-revealed="true"]{animation:holo-card-uncover 800ms cubic-bezier(.16,1,.3,1) both}
  .holo-reveal{--reveal-x:50%;--reveal-y:42%;position:relative;z-index:20;width:var(--card-width,min(94vw,560px));aspect-ratio:5/7;filter:drop-shadow(0 32px 46px oklch(.04 0 0/.48))}
  .holo-reveal-button{position:absolute;inset:0;width:100%;height:100%;padding:0;border:0;border-radius:clamp(22px,5vw,32px);overflow:visible;background:transparent;color:white;font:inherit;cursor:grab;touch-action:none;box-shadow:inset 0 0 0 2px oklch(1 0 0/.64),inset 0 0 34px oklch(1 0 0/.12);-webkit-tap-highlight-color:transparent}
  .holo-reveal-button:active{cursor:grabbing}
  @media (hover:hover) and (pointer:fine){.holo-reveal-button,.holo-reveal-button:active{cursor:pointer}}
  .holo-reveal-button:focus-visible{outline:3px solid white;outline-offset:6px}
  .holo-reveal-half{position:absolute;left:0;width:100%;height:50%;overflow:hidden;background:var(--reveal-b);transition:transform 180ms cubic-bezier(.25,1,.5,1);will-change:transform,opacity}
  .holo-reveal.is-dragging .holo-reveal-half{transition:none}
  .holo-reveal-half::before,.holo-reveal-half::after{position:absolute;left:0;width:100%;height:200%;content:""}
  .holo-reveal-half::before{background:radial-gradient(circle at var(--reveal-x) var(--reveal-y),oklch(1 0 0/.52),transparent 36%),repeating-linear-gradient(125deg,oklch(.78 .18 22/.34) 0%,oklch(.9 .15 90/.32) 8%,oklch(.84 .15 155/.3) 16%,oklch(.82 .13 205/.34) 24%,oklch(.7 .17 275/.34) 32%,oklch(.76 .19 325/.34) 40%,oklch(.78 .18 22/.34) 48%),linear-gradient(145deg,var(--reveal-a),var(--reveal-b));background-blend-mode:soft-light,color-dodge,normal;background-size:100% 100%,280% 280%,100% 100%;background-position:center,var(--reveal-x) var(--reveal-y),center}
  .holo-reveal-half::after{background-image:radial-gradient(circle,oklch(1 0 0/.7) 0 1px,transparent 1.5px),radial-gradient(circle,oklch(.88 .12 205/.7) 0 1px,transparent 1.5px),repeating-linear-gradient(125deg,transparent 0 14px,oklch(1 0 0/.065) 14px 15px,transparent 15px 30px);background-position:0 0,13px 17px,0 0;background-size:31px 37px,43px 47px,auto;mix-blend-mode:color-dodge;opacity:.26;animation:holo-reveal-foil 7s ease-in-out infinite}
  .holo-reveal-half--top{top:0;border-radius:clamp(22px,5vw,32px) clamp(22px,5vw,32px) 0 0;transform:translateY(var(--reveal-top-drag,0))}
  .holo-reveal-half--bottom{bottom:0;border-radius:0 0 clamp(22px,5vw,32px) clamp(22px,5vw,32px);transform:translateY(var(--reveal-bottom-drag,0))}
  .holo-reveal-half--top::before,.holo-reveal-half--top::after{top:0}
  .holo-reveal-half--bottom::before,.holo-reveal-half--bottom::after{bottom:0}
  .holo-reveal-line{position:absolute;z-index:3;top:50%;left:10%;width:80%;height:1px;background:linear-gradient(90deg,transparent,oklch(1 0 0/.9) 18%,oklch(1 0 0/.9) 82%,transparent);box-shadow:0 0 22px white;transform-origin:center}
  .holo-reveal-line::after{position:absolute;top:50%;left:50%;width:20px;height:20px;background:white;clip-path:polygon(50% 0,61% 39%,100% 50%,61% 61%,50% 100%,39% 61%,0 50%,39% 39%);content:"";filter:drop-shadow(0 0 10px white);transform:translate(-50%,-50%)}
  .holo-reveal-copy{position:absolute;z-index:4;inset:0;text-align:center;text-shadow:0 2px 14px oklch(.05 0 0/.45);pointer-events:none}
  .holo-reveal-copy strong{position:absolute;right:10%;bottom:56%;left:10%;font-family:ui-rounded,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;font-size:clamp(1.75rem,7vw,2.65rem);font-weight:760;letter-spacing:-.045em;line-height:.98;text-wrap:balance}
  .holo-reveal-copy small{position:absolute;top:56%;right:10%;left:10%;font-size:.92rem;font-weight:650;letter-spacing:0;transform:translateX(var(--reveal-copy-shift,0));transition:transform 120ms ease}
  .holo-reveal-instruction--desktop{display:none}
  @media (hover:hover) and (pointer:fine){.holo-reveal-instruction--touch{display:none}.holo-reveal-instruction--desktop{display:inline}}
  .holo-reveal.is-opening .holo-reveal-half--top{animation:holo-reveal-top 1050ms cubic-bezier(.65,0,.35,1) forwards}
  .holo-reveal.is-opening .holo-reveal-half--bottom{animation:holo-reveal-bottom 1050ms cubic-bezier(.65,0,.35,1) forwards}
  .holo-reveal.is-opening .holo-reveal-line{animation:holo-reveal-line 600ms cubic-bezier(.16,1,.3,1) forwards}
  .holo-reveal.is-opening .holo-reveal-copy{animation:holo-reveal-copy 180ms ease forwards}
  @keyframes holo-reveal-top{0%{transform:translateY(var(--reveal-top-drag,0))}18%{transform:translateY(-2%)}100%{opacity:0;transform:translateY(-115%) rotateX(-10deg)}}
  @keyframes holo-reveal-bottom{0%{transform:translateY(var(--reveal-bottom-drag,0))}18%{transform:translateY(2%)}100%{opacity:0;transform:translateY(115%) rotateX(10deg)}}
  @keyframes holo-reveal-line{0%{opacity:.6;transform:scaleX(.18)}45%{opacity:1;transform:scaleX(1)}100%{opacity:0;transform:scaleX(1.08)}}
  @keyframes holo-reveal-copy{to{opacity:0;transform:scale(.96)}}
  @keyframes holo-reveal-foil{0%,100%{background-position:0 0,13px 17px;filter:hue-rotate(0deg)}50%{background-position:20px 14px,-8px 31px;filter:hue-rotate(35deg)}}
  @keyframes holo-card-uncover{from{opacity:0;filter:blur(12px);transform:scale(.92)}to{opacity:1;filter:blur(0);transform:scale(1)}}
  @media (pointer:coarse){.holo-reveal-half::after{mix-blend-mode:screen}}
  @media (prefers-reduced-motion:reduce){.holo-reveal-half::after{animation:none}.holo-published-card[data-revealed="true"]{animation:none;opacity:1;filter:none;transform:none}.holo-reveal.is-opening .holo-reveal-half,.holo-reveal.is-opening .holo-reveal-line,.holo-reveal.is-opening .holo-reveal-copy{display:none;animation:none}}
  ${pix ? CAIXINHA_STYLES : ""}${
    azulejo
      ? `${fontFaces(assetOrigin, fontUrl)}
  :root{${vars}}${AZULEJO_STYLES}${AZULEJO_PAGE_STYLES}${pix ? AZULEJO_CAIXINHA_STYLES : ""}`
      : ""
  }${links ? PRO_STYLES : ""}${proMore ? PRO_MORE_STYLES : ""}</style>
</head>
<body${azulejo ? ' data-template="azulejo"' : ""} data-accent="${manifest.accent}" style="--custom-color:${manifest.customColor}">
  <main class="page">
    <div class="holo-published-card"${azulejo || links ? "" : ' inert aria-hidden="true"'}>
      ${renderCardMarkup(manifest, options.photoUrl, productUrl, options.paid)}
    </div>${proMore && links ? "" : links ? renderLinks(links) : `
    <div class="holo-reveal">
      <button class="holo-reveal-button" type="button" aria-label="Deslize para abrir o cartão e ativar movimento">
        <span class="holo-reveal-half holo-reveal-half--top" aria-hidden="true"></span>
        <span class="holo-reveal-half holo-reveal-half--bottom" aria-hidden="true"></span>
        <span class="holo-reveal-line" aria-hidden="true"></span>
        <span class="holo-reveal-copy">
          <strong>Tem um cartão para você.</strong>
          <small>
            <span class="holo-reveal-instruction--touch">Toque ou deslize para abrir</span>
            <span class="holo-reveal-instruction--desktop">Clique para abrir</span>
          </small>
        </span>
      </button>
    </div>`}${pix ? renderPixBox(pix) : ""}${
      proMore && links
        ? `
    <div class="pro-side">${renderLinks(links)}${proPix ? renderProPix(proPix) : ""}${actionsHtml}
    </div>${services?.length ? renderServices(services) : ""}`
        : actionsHtml
    }
  </main>
  <noscript><style>.holo-reveal{display:none}.holo-published-card{opacity:1;filter:none;transform:none}.card-actions{visibility:visible}${azulejo ? ".holo-stage--standalone{touch-action:auto}.azu-copy{overflow-y:auto}" : ""}${pix ? ".pix-box{visibility:visible}.pix-code[hidden]{display:block}.pix-copy{display:none}html{overflow:visible!important}" : ""}${proMore && proPix ? ".pro-pix .pix-code[hidden]{display:block}.pro-pix .pix-copy{display:none}" : ""}</style></noscript>
  <script>${azulejo ? AZULEJO_SCRIPT : ""}${links ? PRO_SCRIPT : interactionScript(azulejo)}${pix || (proMore && proPix) ? CAIXINHA_SCRIPT : ""}</script>
</body>
</html>`;
}
