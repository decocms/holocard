// Pictures made by AI, bought in small packs: the button beside the photo picker and its window.
// The browser only holds the key of the wallet. Credits, Pix and pictures always come from the server.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IMAGE_DAYS, type IMAGE_PACKS, IMAGE_PROMPT_MAX } from "@/core/types";
import { type ImageWallet, imagesWereOpen, keepImagesOpen, savedWallet, storeWallet } from "./saved";

interface AiImage {
  id: string;
  status: "pending" | "running" | "done" | "failed";
  prompt: string;
  error: string | null;
}

interface WalletState {
  pause: "cap" | "down" | null;
  credits: number;
  orders: Array<{ id: string; credits: number; paidAt: number }>;
  images: AiImage[];
  pix: { brCode: string; qr: string; credits: number } | null;
}

const SUGGESTIONS = [
  "Um vira-lata caramelo com gorro de Natal, de porcelana brilhante",
  "Uma capivara tomando sol na praia, em aquarela",
  "Um vaso de flores do cerrado, em colagem de papel colorido",
  "Uma casinha com luzes de Natal em noite de lua, feita de massinha",
];

const FAILURES: Record<string, string> = {
  text: "Não podemos fazer essa imagem. Peça sem pessoas reais, personagens, marcas ou algo que possa ofender.",
  image: "A imagem saiu com algo que não podemos mostrar. Mude um pouco o pedido.",
  check: "Não conseguimos conferir o pedido agora. Espere um minuto e tente de novo.",
  cap: "Chegamos ao limite de imagens de hoje. Volte amanhã.",
  down: "A IA não respondeu agora. Tente de novo mais tarde.",
  failed: "A imagem não saiu. Tente de novo ou mude um pouco o pedido.",
};

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const count = (images: number) => (images === 1 ? "1 imagem" : `${images} imagens`);
const isDrawing = ({ status }: AiImage) => status === "pending" || status === "running";
const keyFromLink = () => location.hash.match(/^#imagens=([0-9a-f]{64})$/)?.[1] ?? null;

function newKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function call<T>(key: string, path = "", body?: object): Promise<T> {
  const response = await fetch(`/api/images${path}`, {
    method: body ? "POST" : "GET",
    headers: { "x-wallet": key, ...(body && { "content-type": "application/json" }) },
    body: body && JSON.stringify(body),
    // One slow answer must not hold back the next check.
    ...(!body && { cache: "no-store", signal: AbortSignal.timeout(10_000) }),
  }).catch(() => {
    throw new Error("Sem internet. Tente de novo.");
  });
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Não deu certo agora. Tente de novo.");
  return payload;
}

export function AiImages({
  packs,
  onUse,
  onOffer,
}: {
  packs: typeof IMAGE_PACKS;
  onUse: (file: File) => void;
  onOffer: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // A tab that the phone dropped and opened again is the same visit.
  const reopenedRef = useRef(imagesWereOpen());
  const offeredRef = useRef(reopenedRef.current);
  /** The same request keeps its id until the server answers, so a lost answer never costs two credits. */
  const requestRef = useRef({ id: "", prompt: "" });
  const stateRef = useRef<WalletState | null>(null);
  /** The wallet on screen: an answer about another one came too late. */
  const keyRef = useRef<string | undefined>(undefined);
  const [wallet, setWallet] = useState(savedWallet);
  const [state, setState] = useState<WalletState | null>(null);
  /** A key that came in a link, waiting for the person to accept it. */
  const [linkKey, setLinkKey] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [pack, setPack] = useState<number>(packs[1].images);
  const [step, setStep] = useState<"auto" | "shop" | "write">("auto");
  const [prompt, setPrompt] = useState("");
  const [shownId, setShownId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pix" | "draw" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const key = wallet?.key;
  const drawing = state?.images.find(isDrawing);
  const made = state?.images.filter(({ status }) => status === "done") ?? [];
  const shown = made.find(({ id }) => id === shownId) ?? made[0];
  const credits = state?.credits ?? 0;
  const chosen = packs.find(({ images }) => images === pack) ?? packs[0];
  const loading = Boolean(key && !state);

  const view = linkKey
    ? "link"
    : loading
      ? "loading"
      : drawing
        ? "drawing"
        : step === "shop"
          ? "shop"
          : state?.pix
            ? "pix"
            : step === "write" && credits > 0
              ? "write"
              : shown
                ? "picture"
                : credits > 0
                  ? "write"
                  : "shop";

  /** Puts an answer of the server on screen and says what changed since the last one. */
  function show(next: WalletState) {
    const last = stateRef.current;
    stateRef.current = next;
    setState(next);
    if (!last) {
      const [latest] = next.images;
      if (latest?.status === "failed" && reopenedRef.current) explainFailure(latest);
      reopenedRef.current = false;
      return;
    }
    const before = last.images.find(isDrawing);
    const after = before && next.images.find(({ id }) => id === before.id);
    if (after?.status === "done") {
      setShownId(after.id);
      setStep("auto");
      setPrompt("");
      setNotice("Sua imagem está pronta.");
    } else if (after?.status === "failed") {
      explainFailure(after);
    } else if (next.orders.length > last.orders.length) {
      setStep("write");
      setError("");
      setNotice(`Pix confirmado! Você tem ${count(next.credits)} para criar.`);
    } else if (last.pix && !next.pix) {
      setStep("shop");
      setNotice("Esse Pix venceu. Se você já pagou, espere um minuto e toque em “Conferir o pagamento”.");
    }
  }

  function explainFailure(image: AiImage) {
    setStep("write");
    setPrompt(image.prompt);
    setNotice("");
    setError(`${FAILURES[image.error ?? ""] ?? FAILURES.failed} Seu crédito voltou.`);
  }

  async function refresh(quiet = true) {
    if (!key) return;
    try {
      const next = await call<WalletState>(key);
      if (keyRef.current === key) show(next);
    } catch (cause) {
      if (!quiet) setError((cause as Error).message);
    }
  }

  function open() {
    if (!offeredRef.current) onOffer();
    offeredRef.current = true;
    keepImagesOpen(true);
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each key.
  useEffect(() => {
    if (keyRef.current === key) return;
    keyRef.current = key;
    stateRef.current = null;
    setState(null);
    refresh(false);
  }, [key]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page opens.
  useEffect(() => {
    const read = () => {
      const received = keyFromLink();
      if (!received) return;
      // The key leaves the address bar, so it is not shared by accident with the page.
      history.replaceState(null, "", location.pathname + location.search);
      if (received !== savedWallet()?.key) setLinkKey(received);
      open();
    };
    if (imagesWereOpen()) open();
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // While a Pix or a picture is on its way, also with the window closed. The server ends both by itself.
  const waiting = Boolean(drawing || state?.pix);
  // biome-ignore lint/correctness/useExhaustiveDependencies: one timer per wait.
  useEffect(() => {
    if (!waiting) return;
    const check = () => {
      if (!document.hidden) refresh();
    };
    const timer = setInterval(check, 5000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [waiting, key]);

  function keepWallet(next: ImageWallet) {
    setUnsaved(!storeWallet(next));
    setWallet(next);
  }

  async function buy() {
    setBusy("pix");
    setError("");
    setNotice("");
    try {
      // Another tab may have made one meanwhile.
      const mine = wallet ?? savedWallet() ?? { key: newKey() };
      const next = await call<WalletState>(mine.key, "/pix", { images: pack });
      if (!wallet) {
        keyRef.current = mine.key;
        keepWallet(mine);
      }
      setStep("auto");
      show(next);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function draw() {
    if (!key) return;
    const text = prompt.trim();
    if (text.length < 4) return setError("Escreva o que você quer na imagem.");
    if (requestRef.current.prompt !== text) requestRef.current = { id: crypto.randomUUID(), prompt: text };
    setBusy("draw");
    setError("");
    setNotice("");
    try {
      const next = await call<WalletState>(key, "", { ...requestRef.current });
      requestRef.current = { id: "", prompt: "" };
      show(next);
    } catch (cause) {
      setError((cause as Error).message);
      refresh();
    } finally {
      setBusy(null);
    }
  }

  function write(text = "") {
    setPrompt(text);
    setStep("write");
    setError("");
    setNotice("");
  }

  const linkBox = wallet ? (
    <KeepLink
      wallet={wallet}
      urgent={unsaved}
      onKept={() => {
        if (keyRef.current === wallet.key) keepWallet({ ...wallet, linkKept: true });
      }}
    />
  ) : null;
  const needsLink = wallet && (unsaved || (!wallet.linkKept && (state?.orders.length ?? 0) > 0));

  return (
    <>
      <button className="ai-offer" type="button" onClick={open}>
        <strong>{drawing ? "Criando a imagem…" : "Criar com IA"}</strong>
        <small>
          {credits > 0
            ? `Você tem ${count(credits)} para criar`
            : `${packs.slice(0, 2).map((item) => `${item.images} por ${brl(item.cents).replace(",00", "")}`).join(" · ")}`}
        </small>
      </button>
      {createPortal(
        <dialog
          className="open-card-dialog"
          ref={dialogRef}
          aria-labelledby="images-title"
          onClose={() => keepImagesOpen(false)}
        >
          <div className="pix-panel">
            <div className="dialog-heading">
              <div>
                <p>Imagem feita por IA</p>
                <h2 id="images-title">
                  {view === "link"
                    ? "Abrir estas imagens aqui?"
                    : view === "pix"
                      ? `Pix de ${brl(packs.find(({ images }) => images === state?.pix?.credits)?.cents ?? 0)}`
                      : view === "picture"
                        ? "Sua imagem."
                        : view === "write"
                          ? "O que a IA desenha?"
                        : "Sem foto? Peça uma imagem."}
                </h2>
              </div>
              <button className="dialog-close" type="button" aria-label="Fechar" onClick={() => dialogRef.current?.close()}>
                ×
              </button>
            </div>

            <p className="ai-notice" role="status">
              {view === "drawing"
                ? "Criando a sua imagem. Costuma levar menos de um minuto. Pode fechar o site: ela fica guardada aqui."
                : view === "loading" && !error
                  ? "Abrindo as suas imagens…"
                  : notice}
            </p>
            {error ? (
              <p className="dialog-error" role="alert">
                {error}
              </p>
            ) : null}
            {view === "loading" && error ? (
              <button
                className="primary-button wide"
                type="button"
                onClick={() => {
                  setError("");
                  refresh(false);
                }}
              >
                Tentar de novo
              </button>
            ) : null}

            {view === "link" && linkKey ? (
              <>
                <p>
                  Este link particular abre os créditos e as imagens de quem o guardou. Aceite só se ele for seu: o que
                  você comprar aqui também vai ficar com quem tem o link.
                </p>
                {wallet ? (
                  <>
                    <p>
                      <strong>Este aparelho já tem outras imagens.</strong> Elas saem daqui. Antes, guarde o link delas:
                    </p>
                    {linkBox}
                  </>
                ) : null}
                <button
                  className="primary-button wide"
                  type="button"
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setStep("auto");
                    keepWallet({ key: linkKey, linkKept: true });
                    setLinkKey(null);
                  }}
                >
                  É meu, abrir aqui
                </button>
                <button
                  className="skip-button"
                  type="button"
                  onClick={() => {
                    setLinkKey(null);
                    if (!wallet) dialogRef.current?.close();
                  }}
                >
                  Não abrir
                </button>
              </>
            ) : null}

            {view === "shop" ? (
              state?.pause ? (
                <p>
                  {state.pause === "cap"
                    ? "Hoje já fizemos todas as imagens do dia, então não estamos vendendo mais. Volte amanhã."
                    : "As imagens estão fora do ar agora, então não estamos vendendo. Tente de novo mais tarde."}
                  {credits > 0 ? ` Você ainda tem ${count(credits)}, e os créditos não vencem.` : null}
                </p>
              ) : (
                <>
                  <p>Você escreve o que quer, uma IA desenha, e a imagem vira a foto do seu cartão.</p>
                  <fieldset className="themes ai-packs">
                    <legend>Quantas imagens?</legend>
                    {packs.map(({ images, cents }) => (
                      <label key={images} className="theme-chip">
                        <input
                          className="theme-radio"
                          type="radio"
                          name="image-pack"
                          checked={pack === images}
                          onChange={() => setPack(images)}
                        />
                        <strong>{count(images)}</strong>
                        <span>{brl(cents)}</span>
                        <small>{brl(cents / images)} cada</small>
                      </label>
                    ))}
                  </fieldset>
                  <button className="primary-button wide" type="button" onClick={buy} disabled={busy !== null}>
                    {busy === "pix" ? "Gerando seu Pix…" : `Pagar ${brl(chosen.cents)} com Pix`}
                  </button>
                  <small>
                    Uma vez só, sem assinatura, e os créditos não vencem. Se a imagem não sair, o crédito volta. Se as
                    imagens do dia acabarem, você usa no dia seguinte. Não fazemos pessoas reais, personagens nem marcas. Veja os{" "}
                    <a href="/termos" target="_blank" rel="noopener">
                      termos
                    </a>{" "}
                    e o{" "}
                    <a href="/reembolso" target="_blank" rel="noopener">
                      reembolso em até 7 dias
                    </a>
                    .
                  </small>
                </>
              )
            ) : null}
            {view === "shop" && credits > 0 ? (
              <button className="skip-button" type="button" onClick={() => write(prompt)}>
                Voltar
              </button>
            ) : null}
            {view === "shop" && key && !credits ? (
              <button className="skip-button" type="button" onClick={() => refresh(false)}>
                Conferir o pagamento
              </button>
            ) : null}

            {view === "pix" && state?.pix ? (
              <>
                {unsaved ? linkBox : null}
                <PixCode {...state.pix} />
                <p className="pix-wait" role="status">
                  Esperando o pagamento de {count(state.pix.credits)}. A confirmação aparece aqui sozinha.
                </p>
                <button className="skip-button" type="button" onClick={() => setStep("shop")}>
                  Escolher outro pacote
                </button>
              </>
            ) : null}

            {view === "drawing" ? <p className="ai-request">“{drawing?.prompt}”</p> : null}

            {view === "write" ? (
              <>
                {needsLink ? linkBox : null}
                <label className="field">
                  <span>O que você quer na imagem?</span>
                  <textarea
                    value={prompt}
                    maxLength={IMAGE_PROMPT_MAX}
                    rows={3}
                    placeholder="Ex.: um tucano de chapéu de festa, em aquarela"
                    aria-describedby="ai-help"
                    onChange={(event) => setPrompt(event.target.value)}
                  />
                </label>
                <div className="ai-suggestions" role="group" aria-label="Ideias para começar">
                  {SUGGESTIONS.map((text) => (
                    <button key={text} type="button" onClick={() => setPrompt(text)}>
                      {text}
                    </button>
                  ))}
                </div>
                <button className="primary-button wide" type="button" onClick={draw} disabled={busy !== null}>
                  {busy === "draw" ? "Enviando…" : "Criar imagem"}
                </button>
                <small id="ai-help">
                  Usa 1 {credits === 1 ? "crédito, o último" : `dos seus ${credits} créditos`}. Seu pedido vai para uma empresa de IA: não escreva dados pessoais. Não fazemos pessoas reais,
                  personagens nem marcas. O resultado pode sair diferente do que você imaginou.
                </small>
              </>
            ) : null}

            {view === "picture" && shown && key ? (
              <Picture
                key={shown.id}
                image={shown}
                walletKey={key}
                onUse={(file) => {
                  onUse(file);
                  dialogRef.current?.close();
                }}
              />
            ) : null}
            {view === "picture" ? (
              <>
                {needsLink ? linkBox : null}
                <button className="skip-button" type="button" onClick={() => (credits > 0 ? write() : setStep("shop"))}>
                  {credits > 0 ? `Criar outra (você tem ${count(credits)})` : "Comprar mais imagens"}
                </button>
                <small>
                  Só você vê esta imagem, até usar em um cartão. Guardamos por {IMAGE_DAYS} dias. No cartão, ela fica
                  enquanto o cartão existir.
                </small>
              </>
            ) : null}

            {made.length > (view === "picture" ? 1 : 0) && view !== "link" && view !== "pix" && key ? (
              <OlderPictures
                images={made.filter((image) => view !== "picture" || image !== shown)}
                walletKey={key}
                onPick={(id) => {
                  setShownId(id);
                  setStep("auto");
                  setNotice("");
                  setError("");
                }}
              />
            ) : null}
            {view === "write" ? (
              <button className="skip-button" type="button" onClick={() => setStep("shop")}>
                Comprar mais imagens
              </button>
            ) : null}
            {wallet && state?.orders.length && view !== "link" ? (
              <details className="ai-details">
                <summary>Meu link e meus pedidos</summary>
                {needsLink && (view === "write" || view === "picture") ? null : linkBox}
                <ul>
                  {state.orders.map((order) => (
                    <li key={order.id}>
                      {new Date(order.paidAt).toLocaleDateString("pt-BR")}, {count(order.credits)}. Pedido{" "}
                      <span>{order.id}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}

/** The way back when this browser forgets, or on another device. */
function KeepLink({ wallet, urgent, onKept }: { wallet: ImageWallet; urgent: boolean; onKept: () => void }) {
  const link = `${location.origin}/#imagens=${wallet.key}`;
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div className="ai-keep">
      <p>
        <strong>{urgent ? "Copie este link antes de pagar." : "Guarde este link."}</strong>{" "}
        {urgent
          ? "Este navegador não deixa guardar nada: sem o link, você perde os créditos ao sair da página."
          : "Ele abre seus créditos e suas imagens em outro aparelho, ou se este navegador esquecer. No iPhone, isso pode acontecer depois de 7 dias sem visitar o site."}{" "}
        Quem tem o link usa os seus créditos: mande só para você.
      </p>
      <input
        className="pix-code"
        readOnly
        aria-label="Seu link particular"
        value={link}
        onFocus={(event) => event.target.select()}
      />
      <button
        type="button"
        onClick={() =>
          navigator.clipboard.writeText(link).then(
            () => {
              setCopied(true);
              // Stays a moment on screen, so the person sees that it worked.
              setTimeout(onKept, 2500);
            },
            () => setCopied(false),
          )
        }
      >
        {copied ? "Copiado! Cole em um lugar seu" : "Copiar meu link"}
      </button>
      <span role="status">{copied === false ? "Não deu para copiar. Toque no link e copie por lá." : null}</span>
    </div>
  );
}

function PixCode({ brCode, qr }: { brCode: string; qr: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <>
      <img className="pix-qr" src={qr} alt="QR code do Pix" />
      <button
        className="primary-button wide"
        type="button"
        onClick={() =>
          navigator.clipboard.writeText(brCode).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? "Copiado! Agora cole no app do banco" : "Copiar código do Pix"}
      </button>
      <input
        className="pix-code"
        readOnly
        aria-label="Código do Pix copia e cola"
        value={brCode}
        onFocus={(event) => event.target.select()}
      />
      {copied === false ? (
        <p className="dialog-error" role="alert">
          Não deu para copiar. Toque no código e copie por lá.
        </p>
      ) : null}
    </>
  );
}

/** The file needs the key in a header, so an <img> cannot ask for it alone. */
function usePicture(id: string, walletKey: string) {
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let url = "";
    let gone = false;
    fetch(`/api/images/${id}`, { headers: { "x-wallet": walletKey } })
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(String(response.status)))))
      .then((blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setPicture({ file: new File([blob], "imagem.jpg", { type: "image/jpeg" }), url });
      })
      .catch(() => setFailed(true));
    return () => {
      gone = true;
      URL.revokeObjectURL(url);
    };
  }, [id, walletKey]);
  return { picture, failed };
}

function Picture({ image, walletKey, onUse }: { image: AiImage; walletKey: string; onUse: (file: File) => void }) {
  const { picture, failed } = usePicture(image.id, walletKey);
  return (
    <>
      <div className="ai-picture">
        {picture ? <img src={picture.url} alt={`Imagem feita por IA. Pedido: ${image.prompt}`} /> : null}
        {failed ? <p role="alert">Não deu para abrir a imagem. Feche esta janela e tente de novo.</p> : null}
      </div>
      <button
        className="primary-button wide"
        type="button"
        disabled={!picture}
        onClick={() => picture && onUse(picture.file)}
      >
        Usar no meu cartão
      </button>
    </>
  );
}

function OlderPictures({
  images,
  walletKey,
  onPick,
}: {
  images: AiImage[];
  walletKey: string;
  onPick: (id: string) => void;
}) {
  // The files only load when the person asks to see them.
  const [open, setOpen] = useState(false);
  return (
    <details className="ai-details" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Minhas imagens ({images.length})</summary>
      {open ? (
        <div className="ai-older">
          {images.map((image) => (
            <OlderPicture key={image.id} image={image} walletKey={walletKey} onPick={onPick} />
          ))}
        </div>
      ) : null}
    </details>
  );
}

function OlderPicture({
  image,
  walletKey,
  onPick,
}: {
  image: AiImage;
  walletKey: string;
  onPick: (id: string) => void;
}) {
  const { picture } = usePicture(image.id, walletKey);
  return (
    <button type="button" aria-label={`Abrir: ${image.prompt}`} onClick={() => onPick(image.id)}>
      {picture ? <img src={picture.url} alt="" /> : null}
    </button>
  );
}
