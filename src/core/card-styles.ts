// What the creator page needs from the card at first paint. Kept apart from card.ts so the
// landing bundle does not carry the renderer; "Ver como chega" loads that on demand.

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
@media (hover:none){.holo-photo-foil,.holo-sparkle,.holo-back-foil{animation:holo-idle 7s ease-in-out 3 forwards}}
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

/** Opens WhatsApp on the contact list with the message ready to send. */
export function whatsappUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
