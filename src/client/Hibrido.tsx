// /hibrido: one photo and one phrase become a card with art made around the person. The card
// is made before any payment and shown only on this device; R$ 2,99 by Pix unlocks the link.
import { useEffect, useRef, useState } from "react";
import { HYBRID_MESSAGE_MAX, HYBRID_OCCASIONS, HYBRID_PRICE_CENTS, HYBRID_UNPAID_DAYS, type HybridOccasion, hybridShareText } from "@/core/hibrido";
import type { PublicCard } from "@/core/types";

const STORE = "holocard:hibridos";
const PRICE = `R$ ${(HYBRID_PRICE_CENTS / 100).toFixed(2).replace(".", ",")}`;
/** What the image model draws. The photo is cropped to the nearest, so its matte lands on the same pixels. */
const RATIOS = [[1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9]] as const;
const STAGES = ["Olhando a sua foto…", "Recortando com cuidado…", "Pintando o cenário…", "Fazendo o que fica na frente…", "Montando o cartão…"];

interface Saved {
  id: string;
  editToken: string;
  url: string;
}
type Status = { status: "pending" | "running" | "done" | "failed"; paid: boolean; error?: string; canRetry?: boolean };
type Pix = { brCode: string; qr: string };

const params = new URLSearchParams(location.search);
const from = params.get("de") === "cartao" ? "hibrido-cartao" : "hibrido";

function send(name: string) {
  navigator.sendBeacon?.("/e", JSON.stringify({ name, path: location.pathname, from }));
}

function savedCards(): Saved[] {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "[]") as Saved[];
  } catch {
    return [];
  }
}
function keep(card: Saved) {
  try {
    localStorage.setItem(STORE, JSON.stringify([card, ...savedCards().filter(({ id }) => id !== card.id)].slice(0, 20)));
  } catch {} // private mode: the cookie still opens the card on this device
}

/** Center crop to the nearest ratio the model draws, at most 1600 px, as JPEG. */
async function preparePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const ratio = bitmap.width / bitmap.height;
  const [x, y] = RATIOS.reduce((best, item) => (Math.abs(item[0] / item[1] / ratio - 1) < Math.abs(best[0] / best[1] / ratio - 1) ? item : best));
  const target = x / y;
  const sw = ratio > target ? bitmap.height * target : bitmap.width;
  const sh = ratio > target ? bitmap.height : bitmap.width / target;
  const scale = Math.min(1, 1600 / Math.max(sw, sh));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(canvas.width / target);
  canvas.getContext("2d")?.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("Não conseguimos ler essa foto. Escolha outra.");
  return blob;
}

async function api<T>(path: string, init: RequestInit = {}, editToken?: string): Promise<T> {
  const response = await fetch(path, { ...init, headers: { ...(init.headers ?? {}), ...(editToken && { "x-edit-token": editToken }) } });
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(body.error ?? "Não deu certo agora. Tente de novo.");
  return body;
}

/**
 * The WhatsApp preview, drawn here from the card's own files: the whole card in the middle (scenery,
 * the person through the matte, the front, the occasion in big type) over its own scenery, blurred.
 * WhatsApp crops a square from the middle, so the card is what is always seen.
 */
async function socialImage(id: string, card: PublicCard): Promise<Blob | null> {
  const page = await (await fetch(new URL(card.url).pathname, { credentials: "same-origin" })).text();
  const layout = JSON.parse(new DOMParser().parseFromString(page, "text/html").querySelector("[data-layout]")?.getAttribute("data-layout") ?? "null");
  if (!layout) return null;
  const load = (kind: string) =>
    new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = `/media/${id}/${kind}`;
    });
  const [background, photo, mask, front] = await Promise.all(["background", "photo", "mask", "front"].map(load));
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext("2d");
  if (!context || !background || !photo || !mask || !front) return null;
  const cover = (image: HTMLImageElement, x: number, y: number, w: number, h: number) => {
    const scale = Math.max(w / image.width, h / image.height);
    context.drawImage(image, x + (w - image.width * scale) / 2, y + (h - image.height * scale) / 2, image.width * scale, image.height * scale);
  };
  context.filter = "blur(28px) brightness(0.55)";
  cover(background, -60, -60, 1320, 750);
  context.filter = "none";
  // The board is 500 by 700, here 0.84 of it, with room for its shadow.
  const k = 0.84;
  const left = (1200 - 500 * k) / 2;
  const top = (630 - 700 * k) / 2;
  context.save();
  context.shadowColor = "rgb(0 0 0 / 0.5)";
  context.shadowBlur = 40;
  context.shadowOffsetY = 16;
  context.fillStyle = layout.palette.ground;
  context.fillRect(left, top, 500 * k, 700 * k);
  context.restore();
  context.save();
  context.beginPath();
  context.rect(left, top, 500 * k, 700 * k);
  context.clip();
  cover(background, left, top, 500 * k, 700 * k);
  const person = document.createElement("canvas");
  person.width = Math.round(layout.person.w * k);
  person.height = Math.round(layout.person.h * k);
  const cut = person.getContext("2d");
  if (!cut) return null;
  cut.drawImage(photo, 0, 0, person.width, person.height);
  cut.globalCompositeOperation = "destination-in";
  cut.drawImage(mask, 0, 0, person.width, person.height);
  context.drawImage(person, left + layout.person.x * k, top + layout.person.y * k);
  cover(front, left, top + layout.frontShift * k, 500 * k, 700 * k);
  // The occasion, not the phrase: the phrase is for whoever opens the card.
  const gradient = context.createLinearGradient(0, top + (layout.textTop - 40) * k, 0, top + 700 * k);
  gradient.addColorStop(0, "transparent");
  gradient.addColorStop(0.35, layout.palette.ground);
  context.fillStyle = gradient;
  context.fillRect(left, top + (layout.textTop - 40) * k, 500 * k, (740 - layout.textTop) * k);
  context.fillStyle = layout.words;
  await document.fonts.load(`880 ${Math.round(52 * k)}px Anybody`).catch(() => {});
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = `880 ${Math.round(52 * k)}px Anybody, system-ui, sans-serif`;
  context.fillText(card.manifest.occasion || card.manifest.title, 600, top + 610 * k, 460 * k);
  context.restore();
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
}

export default function Hibrido() {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const [occasion, setOccasion] = useState<HybridOccasion>("aniversario");
  const [signature, setSignature] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [card, setCard] = useState<Saved | null>(() => savedCards().find(({ id }) => id === params.get("cartao")) ?? null);
  const [status, setStatus] = useState<Status | null>(null);
  const [pix, setPix] = useState<Pix | null>(null);
  const [stage, setStage] = useState(0);
  const [copied, setCopied] = useState(false);
  const payShown = useRef(false);

  useEffect(() => send("creator_start"), []);

  // While it is being made, and while a Pix waits: ask every 4 seconds.
  useEffect(() => {
    if (!card) return;
    let stop = false;
    const tick = async () => {
      try {
        const next = await api<Status>(`/api/hibrido/${card.id}`, {}, card.editToken);
        if (!stop) setStatus(next);
      } catch (failure) {
        if (!stop) setError((failure as Error).message);
      }
    };
    void tick();
    const timer = setInterval(() => {
      if (status?.status === "done" && (status.paid || !pix)) return;
      void tick();
    }, 4000);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [card, pix, status?.status, status?.paid]);

  useEffect(() => {
    if (status?.status !== "pending" && status?.status !== "running") return;
    const timer = setInterval(() => setStage((value) => Math.min(STAGES.length - 1, value + 1)), 14000);
    return () => clearInterval(timer);
  }, [status?.status]);

  // Once the card exists, its WhatsApp preview is drawn here and sent. It stays private until the Pix.
  useEffect(() => {
    if (!card || status?.status !== "done") return;
    const flag = `holocard:hibrido-social:${card.id}`;
    if (localStorage.getItem(flag)) return;
    void (async () => {
      try {
        const { card: published } = await api<{ card: PublicCard }>(`/api/cards/${card.id}`, {}, card.editToken);
        const image = await socialImage(card.id, published);
        if (!image) return;
        await api(`/api/cards/${card.id}/social`, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: image }, card.editToken);
        localStorage.setItem(flag, "1");
      } catch {} // the locked preview stays; the card itself is fine
    })();
  }, [card, status?.status]);

  useEffect(() => {
    if (status?.status === "done" && !status.paid && !payShown.current) {
      payShown.current = true;
      send("unlock_pay_view");
    }
  }, [status]);

  async function choose(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      const prepared = await preparePhoto(file);
      setPhoto(prepared);
      setPreview(URL.createObjectURL(prepared));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!photo) return setError("Escolha uma foto.");
    if (!message.trim()) return setError("Escreva a sua frase.");
    if (!consent) return setError("Confirme a caixinha sobre a foto.");
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("photo", photo, "foto.jpg");
      form.set("message", message.trim());
      form.set("occasion", occasion);
      form.set("signature", signature.trim());
      form.set("consent", "yes");
      const { card: made } = await api<{ card: PublicCard & { editToken: string } }>("/api/hibrido", { method: "POST", body: form });
      const saved = { id: made.id, editToken: made.editToken, url: made.url };
      keep(saved);
      history.replaceState(null, "", `/hibrido?cartao=${made.id}`);
      setStage(0);
      setStatus({ status: "pending", paid: false });
      setCard(saved);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!card) return;
    setBusy(true);
    setError("");
    try {
      const answer = await api<{ paid: boolean } & Partial<Pix>>(`/api/cards/${card.id}/pix`, { method: "POST" }, card.editToken);
      if (answer.paid) setStatus((value) => value && { ...value, paid: true });
      else if (answer.brCode && answer.qr) setPix({ brCode: answer.brCode, qr: answer.qr });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (!card) return;
    setBusy(true);
    try {
      setStatus(await api<Status>(`/api/hibrido/${card.id}/retry`, { method: "POST" }, card.editToken));
      setStage(0);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    history.replaceState(null, "", "/hibrido");
    setCard(null);
    setStatus(null);
    setPix(null);
    setError("");
    payShown.current = false;
  }

  const making = card && (!status || status.status === "pending" || status.status === "running");
  const ready = card && status?.status === "done";

  return (
    <main className="hy-app">
      <header className="hy-head">
        <a href="/" className="hy-logo">holocard ✦</a>
      </header>
      {!card && (
        <section className="hy-intro">
          <h1>Sua foto vira um cartão de cinema.</h1>
          <p>A IA pinta um cenário só para a sua frase, e você fica na frente. O rosto é a sua foto de verdade, sem retoque.</p>
          <p className="hy-price">Você vê o cartão pronto antes de pagar. Para liberar o link: {PRICE} no Pix.</p>
        </section>
      )}
      {!card && (
        <form className="hy-form" onSubmit={create}>
          <label className="hy-photo">
            {preview ? <img src={preview} alt="A foto escolhida" /> : <span>Escolher foto</span>}
            <input type="file" accept="image/*" onChange={(event) => void choose(event.target.files?.[0])} />
          </label>
          <small className="hy-hint">Funciona melhor com rosto bem iluminado e nítido, de uma a cinco pessoas ou bichos.</small>
          <fieldset className="hy-occasions">
            <legend>Ocasião</legend>
            {Object.entries(HYBRID_OCCASIONS).map(([value, label]) => (
              <label key={value} className={occasion === value ? "is-on" : ""}>
                <input type="radio" name="occasion" value={value} checked={occasion === value} onChange={() => setOccasion(value as HybridOccasion)} />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="hy-field">
            <span>Sua frase</span>
            <textarea value={message} maxLength={HYBRID_MESSAGE_MAX} rows={3} placeholder="Vó, 80 anos de histórias e bolo de fubá. Te amo!" onChange={(event) => setMessage(event.target.value)} />
            <small>{message.length}/{HYBRID_MESSAGE_MAX}. O texto sai como você escrever.</small>
          </label>
          <label className="hy-field">
            <span>Assinatura (opcional)</span>
            <input value={signature} maxLength={60} placeholder="Com amor, Ana" onChange={(event) => setSignature(event.target.value)} />
          </label>
          <label className="hy-consent">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>Tenho 18 anos ou mais, e a foto é minha ou de quem me deixou usar. Ela vai para uma IA de fora (Google, pela OpenRouter) só para fazer este cartão.</span>
          </label>
          {error && <p className="hy-error" role="alert">{error}</p>}
          <button className="hy-primary" disabled={busy}>{busy ? "Enviando…" : "Criar meu cartão"}</button>
          <small className="hy-hint">
            Ao continuar, você aceita os <a href="/termos">termos</a> e a <a href="/privacidade">privacidade</a>. Cartão não liberado em {HYBRID_UNPAID_DAYS} dias é apagado.
          </small>
        </form>
      )}
      {making && (
        <section className="hy-making" aria-live="polite">
          <div className="hy-making-card" aria-hidden="true"><span>✦</span></div>
          <p className="hy-stage">{STAGES[stage]}</p>
          <small>Leva uns dois minutos. Pode deixar esta página aberta ou voltar depois por este mesmo aparelho.</small>
        </section>
      )}
      {card && status?.status === "failed" && (
        <section className="hy-panel" role="alert">
          <h2>Não deu certo desta vez</h2>
          <p>{status.error} Nada foi cobrado.</p>
          {status.canRetry && <button className="hy-primary" disabled={busy} onClick={() => void retry()}>Tentar de novo</button>}
          <button className="hy-quiet" onClick={startOver}>Usar outra foto</button>
        </section>
      )}
      {ready && (
        <section className="hy-ready">
          <iframe className="hy-frame" src={new URL(card.url).pathname} title="Seu cartão" />
          {status.paid ? (
            <div className="hy-panel">
              <h2>Link liberado ✦</h2>
              <a className="hy-whatsapp" href={`https://wa.me/?text=${encodeURIComponent(hybridShareText(card.url))}`} target="_blank" rel="noopener" onClick={() => send("unlock_share")}>
                Mandar no WhatsApp
              </a>
              <button className="hy-quiet" onClick={() => void navigator.clipboard.writeText(card.url).then(() => setCopied(true))}>{copied ? "Link copiado" : "Copiar o link"}</button>
            </div>
          ) : pix ? (
            <div className="hy-panel">
              <h2>Pague {PRICE} no Pix</h2>
              <img className="hy-qr" src={pix.qr} alt="QR code do Pix" />
              <button className="hy-primary" onClick={() => void navigator.clipboard.writeText(pix.brCode).then(() => setCopied(true))}>{copied ? "Código copiado" : "Copiar Pix copia e cola"}</button>
              <p className="hy-hint">Assim que o Pix cair, o link abre para todo mundo. Esta tela muda sozinha.</p>
              <button className="hy-quiet" disabled={busy} onClick={() => void pay()}>Já paguei</button>
            </div>
          ) : (
            <div className="hy-panel">
              <h2>Gostou? Libere o link.</h2>
              <p>Só você está vendo. Por {PRICE}, quem receber o link vê o cartão inteiro, para sempre.</p>
              <button className="hy-primary" disabled={busy} onClick={() => void pay()}>{busy ? "Gerando o Pix…" : `Liberar por ${PRICE}`}</button>
              <button className="hy-quiet" onClick={startOver}>Fazer outro</button>
            </div>
          )}
          {error && <p className="hy-error" role="alert">{error}</p>}
        </section>
      )}
    </main>
  );
}
