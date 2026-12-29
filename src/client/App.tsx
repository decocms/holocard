import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  CARD_ACCENTS,
  CARD_FINISHES,
  CARD_FRAMES,
  type CardManifest,
  CardManifestSchema,
  CARD_PATTERNS,
  CARD_TEMPLATES,
  type ClientEvent,
  type IMAGE_PACKS,
  INVALID_KEY,
  MODEL_ACCENTS,
  type PublicCard,
} from "@/core/types";
import { formatPixKey, PIX_KEY_LABELS, storedPixKey } from "@/core/brcode";
import { type AgentPromptKind, agentPrompt } from "@/core/agent-prompt";
import { askedRows, azulejoPatterns, azulejoVars, photoRows } from "@/core/azulejo";
import { type CaixinhaJob, caixinhaShareText } from "@/core/caixinha";
import { whatsappUrl } from "@/core/card-styles";
import { type Prefill, readPrefill } from "@/core/prefill";
import { CARD_THEMES, type CardTheme, phraseOf, themedManifest } from "@/core/themes";
import { themeOrder } from "@/core/datas";
import { themeAnimal } from "@/core/animais";
import {
  CaixinhaFields,
  caixinhaFields,
  caixinhaPreview,
  NEW_CAIXINHA,
  NEW_PIX,
  PixFields,
  readPixDraft,
} from "./Caixinha";
import { drawAzulejoPreview } from "./azulejoPreview";
import { NEW_PRO, ProFields, proFields, ProLinksPreview, proPreview } from "./Profissional";
import { CARD_LINKS_MAX, type CardLinkItem, proShareText, readCardLinks } from "@/core/profissional";
import { CardLinksEditor } from "./CardLinks";
import { HoloCard, MiniCard } from "./HoloCard";
import { AiImages } from "./Images";
import { type CreatedCard, isPaying, keepPixVisit, pixVisit, savedCards, storeCards } from "./saved";

/** public/exemplos: the animals, shown and published while there is no photo. */
const samplePhoto = (file: string, size = "") => `/exemplos/${file}${size}.webp`;
const themePhoto = (theme: CardTheme, size = "") => samplePhoto(themeAnimal(theme).file, size);

/** The date coming up leads, in São Paulo time; /natal stays on Natal. */
const ORDER = themeOrder();
const THEMES = ORDER.map((id) => [id, CARD_THEMES[id]] as const);
const FIRST_THEME: CardTheme = location.pathname.startsWith("/natal") ? "natal" : ORDER[0]!;

interface PixCharge {
  brCode: string;
  qr: string;
  /** On this device's clock. */
  deadline: number;
}

/** /caixinha is this same screen with other fields. */
const CAIXINHA = location.pathname.startsWith("/caixinha");
/** And so is /profissional: a business card with buttons for the contacts. */
const PRO = location.pathname.startsWith("/profissional");

// "cartao": the visitor came from the link under a card someone sent them.
const SOURCE = new URLSearchParams(location.search).get("de") === "cartao"
  ? "cartao"
  : location.pathname.startsWith("/natal")
    ? "natal"
    : CAIXINHA
      ? "caixinha"
      : PRO
        ? "profissional"
        : "home";

function sendEvent(name: ClientEvent, from = SOURCE, extra?: Record<string, string>) {
  navigator.sendBeacon?.("/e", JSON.stringify({ name, path: location.pathname, from, ...extra }));
}

/** The card written in the link, if any. /caixinha is filled in by hand: the link has no fields for it. */
const linkedCard = (): Prefill | null => (CAIXINHA || PRO ? null : readPrefill(location.hash));
const LINK_COPIED = "Link copiado";
const LINKS_HELP = `Como um linktree: botões embaixo do cartão, até ${CARD_LINKS_MAX}. Sites abrem numa aba nova.`;
const KEEP_ACCESS =
  "Sem senha, só este navegador edita ou apaga o cartão, e ele pode perder esse acesso sozinho. No iPhone, depois de 7 dias sem visitar o site.";
const KEEP_CAIXINHA =
  "para poder trocar a chave Pix depois. Sem ela, só este navegador muda ou apaga a caixinha, e ele pode perder esse acesso sozinho. No iPhone, depois de 7 dias sem visitar o site.";
const TEMPLATE_LABELS: Record<CardManifest["template"], string> = {
  aurora: "Aurora",
  confetti: "Confete",
  keepsake: "Lembrança",
  azulejo: "Azulejo",
};
const ACCENT_LABELS: Record<CardManifest["accent"], string> = {
  rose: "Rosa",
  aqua: "Azul",
  sun: "Dourado",
  violet: "Violeta",
  mint: "Menta",
  natal: "Natal",
  custom: "Personalizada",
  caixinha: "Caixinha",
  carnaval: "Carnaval",
  pascoa: "Páscoa",
  maes: "Dia das Mães",
  namorados: "Namorados",
  junina: "Festa Junina",
  pais: "Dia dos Pais",
  criancas: "Crianças",
};
const FRAME_LABELS: Record<CardManifest["frame"], string> = {
  silver: "Prata",
  gold: "Dourada",
  prism: "Prisma",
  ink: "Escura",
  copper: "Cobre",
  pearl: "Pérola",
};
const PATTERN_LABELS: Record<CardManifest["pattern"], string> = {
  none: "Sem padrão",
  rays: "Raios",
  grid: "Grade",
  sparkles: "Brilhos",
  waves: "Ondas",
  stars: "Estrelas",
};
const FINISH_LABELS: Record<(typeof CARD_FINISHES)[number], string> = {
  snow: "Neve animada",
  frame: "Moldura especial",
};
const SOCIAL_THEME_COLORS: Record<CardManifest["accent"], [string, string]> = {
  rose: ["oklch(0.49 0.19 353)", "oklch(0.38 0.12 204)"],
  aqua: ["oklch(0.5 0.13 205)", "oklch(0.4 0.14 255)"],
  sun: ["oklch(0.56 0.14 76)", "oklch(0.45 0.14 25)"],
  violet: ["oklch(0.49 0.17 305)", "oklch(0.42 0.14 265)"],
  mint: ["oklch(0.48 0.12 160)", "oklch(0.4 0.11 200)"],
  natal: ["oklch(0.5 0.19 27)", "oklch(0.36 0.1 155)"],
  custom: ["#e72e83", "#3a1328"],
  caixinha: ["oklch(0.56 0.14 76)", "oklch(0.45 0.14 25)"],
  carnaval: ["oklch(0.5 0.17 345)", "oklch(0.42 0.1 200)"],
  pascoa: ["oklch(0.46 0.07 35)", "oklch(0.48 0.1 155)"],
  maes: ["oklch(0.48 0.09 185)", "oklch(0.5 0.13 0)"],
  namorados: ["oklch(0.5 0.19 20)", "oklch(0.36 0.12 8)"],
  junina: ["oklch(0.52 0.17 38)", "oklch(0.44 0.08 85)"],
  pais: ["oklch(0.45 0.06 245)", "oklch(0.52 0.12 65)"],
  criancas: ["oklch(0.46 0.15 290)", "oklch(0.55 0.14 90)"],
};

export default function App() {
  const startedRef = useRef(false);
  const resultRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const adjustRef = useRef<HTMLDetailsElement>(null);
  const newPhotoRef = useRef<HTMLInputElement>(null);
  const openDialogRef = useRef<HTMLDialogElement>(null);
  const pixDialogRef = useRef<HTMLDialogElement>(null);
  const slugInputRef = useRef<HTMLInputElement>(null);
  // Back from a Pix in a tab the phone had dropped, or null.
  const [returning] = useState(() => {
    const visit = pixVisit();
    // A new link wins over a Pix nobody is paying, if the card can still be found in "Meus cartões".
    const leave =
      visit && linkedCard() && !isPaying(visit) && savedCards().some(({ id }) => id === visit.card.id);
    return leave ? null : visit;
  });
  const draftManifestRef = useRef<CardManifest | null>(returning?.card.manifest ?? null);
  const sealGoneRef = useRef("");
  // A card that came written in the link, usually by an agent, waiting for the person to publish it.
  const [arrived] = useState(() => linkedCard());
  const [link, setLink] = useState(arrived);
  // Opened while something was being saved: applied right after.
  const [nextLink, setNextLink] = useState<{ link: Prefill; duringCreation: boolean } | null>(null);
  const [promptCopy, setPromptCopy] = useState<"copied" | "blocked" | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [theme, setTheme] = useState<CardTheme>(arrived?.theme ?? FIRST_THEME);
  const [message, setMessage] = useState(arrived?.message ?? "");
  const [title, setTitle] = useState(arrived?.title ?? "");
  const [signature, setSignature] = useState(arrived?.signature ?? "");
  const [caixinha, setCaixinha] = useState(NEW_CAIXINHA);
  const [pro, setPro] = useState(NEW_PRO);
  const [newLinks, setNewLinks] = useState<CardLinkItem[]>([]);
  const [newPix, setNewPix] = useState(NEW_PIX);
  const [pixChanged, setPixChanged] = useState(false);
  const [consent, setConsent] = useState(false);
  const [newPhotoConsent, setNewPhotoConsent] = useState(false);
  const [existingUrl, setExistingUrl] = useState("");
  const [existingPassword, setExistingPassword] = useState("");
  const [editorPassword, setEditorPassword] = useState("");
  const [slugDraft, setSlugDraft] = useState("");
  const [isEditingSlug, setIsEditingSlug] = useState(false);
  const [openError, setOpenError] = useState("");
  const [revisionPrompt, setRevisionPrompt] = useState("");
  const [card, setCard] = useState<CreatedCard | null>(returning?.card ?? null);
  const [saved, setSaved] = useState(savedCards);
  /** The browser refused to save the cards: their keys go away with the page. */
  const [keysUnsaved, setKeysUnsaved] = useState(
    () => returning !== null && !savedCards().some(({ id }) => id === returning.card.id),
  );
  const [adjusting, setAdjusting] = useState(false);
  const [busy, setBusy] = useState<
    "create" | "photo" | "newphoto" | "open" | "save" | "slug" | "password" | "revise" | "delete" | "pix" | null
  >(null);
  const [isDirty, setIsDirty] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  /** Formatted price, or empty while Pix is off. */
  const [price, setPrice] = useState("");
  /** Paid AI pictures, or nothing while they are off. */
  const [imagePacks, setImagePacks] = useState<typeof IMAGE_PACKS>();
  const [imageSales, setImageSales] = useState(false);
  const aiPhotoRef = useRef(false);
  const [charge, setCharge] = useState<PixCharge | null>(null);
  const [pixError, setPixError] = useState("");
  const [pixCopied, setPixCopied] = useState(false);
  const [pixStarted, setPixStarted] = useState(returning !== null);
  const [pixOpen, setPixOpen] = useState(returning?.open ?? false);
  const [pixDeadline, setPixDeadline] = useState(returning?.deadline);
  const [recipientView, setRecipientView] = useState<{ html: string; example: boolean; fakePix: boolean } | null>(null);
  const cardId = card?.id;
  const recipientFrame = useRef<HTMLIFrameElement>(null);

  // Esc pressed inside the preview reaches its frame, not this page: the frame tells us.
  useEffect(() => {
    if (!recipientView) return;
    const onMessage = (event: MessageEvent) => {
      const frame = recipientFrame.current;
      if (event.data === "preview-close" && frame && event.source === frame.contentWindow) frame.closest("dialog")?.close();
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [recipientView]);

  /** The link brought a phrase that does not fit: the one of the theme must not take its place. */
  const phraseLost = Boolean(link?.messageTooLong && !message.trim());
  const preview = CAIXINHA
    ? caixinhaPreview(caixinha)
    : PRO
      ? proPreview(pro)
      : themedManifest(theme, {
        message: phraseOf(theme, message),
        title,
        signature,
      });
  const { accent, customColor, pix: publishedPix, template } = card?.manifest ?? preview;
  // The site wears the tiles of the card. An older caixinha has no accent of its own.
  const look = { accent: publishedPix && template !== "azulejo" ? "caixinha" : accent, customColor } as const;
  const page = azulejoVars(look)["--deep"];
  const azulejo = card?.manifest.template === "azulejo";
  const photoHeightLabel = !card
    ? ""
    : !azulejo
      ? `${card.manifest.photoHeight}%`
      : askedRows(card.manifest) === "auto"
        ? "Automática"
        : `${Math.round((photoRows(card.manifest) / 7) * 100)}%`;
  const cardPix = card?.manifest.pix && storedPixKey(card.manifest.pix.key);

  // The page color follows the card, up to the bars around the page on a phone.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the color says when the look changes.
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--page", page);
    for (const [name, value] of Object.entries({ ...azulejoVars(look), ...azulejoPatterns(look) })) {
      root.setProperty(name, value);
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", page);
  }, [page, accent]);

  useEffect(() => {
    if (!cardId) return;
    window.scrollTo({ top: 0 });
    resultRef.current?.focus({ preventScroll: true });
  }, [cardId]);

  useEffect(() => {
    fetch("/api/pix")
      .then(readJson)
      .then((pix) => {
        if (!pix.enabled || !pix.priceCents) return;
        setPrice((pix.priceCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
        setImagePacks(pix.imagePacks);
        setImageSales(Boolean(pix.imageSales));
      })
      .catch(() => undefined);
  }, []);

  // The saved copy may be older than a payment or a refund.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when the card changes.
  useEffect(() => {
    if (cardId) refreshPaid(cardId).catch(() => undefined);
  }, [cardId]);

  useEffect(() => {
    keepPixVisit(card && pixStarted ? { card, open: pixOpen, deadline: pixDeadline } : null);
  }, [card, pixStarted, pixOpen, pixDeadline]);

  // Picks the Pix up where it was. The server answers with the same code, or with the payment.
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the page learns Pix is on.
  useEffect(() => {
    if (!price || !card || !pixStarted) return;
    if (pixOpen) {
      pixDialogRef.current?.showModal();
      if (pixDeadline || !card.noPassword) requestPix();
    } else if (pixDeadline && pixDeadline > Date.now() + 90_000) requestPix();
  }, [price]);

  // Back on this tab, the key may have been changed on another device.
  const isCaixinha = Boolean(cardPix);
  /** What the person answers for when they tick the confirmation. */
  const publishing =
    [photo && "esta foto", CAIXINHA && "esta chave Pix", PRO && "estes contatos"].filter(Boolean).join(" e ") || "este cartão";
  const picture = photo ? "foto" : "imagem";
  // The cat in an apron is the one that works for anything.
  const animal = CAIXINHA ? samplePhoto(`caixinha-${caixinha.job}`) : PRO ? samplePhoto("caixinha-outro") : themePhoto(theme);
  // biome-ignore lint/correctness/useExhaustiveDependencies: one listener per card.
  useEffect(() => {
    if (!isCaixinha || !cardId) return;
    const check = () => {
      if (!document.hidden) refreshPaid(cardId).catch(() => undefined);
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [isCaixinha, cardId]);

  // Waits for the bank: every 5 seconds while the page is visible, until paid or expired.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one timer per charge.
  useEffect(() => {
    if (!charge || !cardId) return;
    let checking = false;
    const check = async () => {
      if (document.hidden || checking) return;
      checking = true;
      const expired = Date.now() > charge.deadline;
      const published = await refreshPaid(cardId).catch(() => null);
      checking = false;
      if (!published?.paid && !expired) return;
      clearInterval(timer);
      setCharge((current) => (current === charge ? null : current));
      if (!published?.paid) setPixError("Esse Pix venceu. Se você já pagou, espere um minuto e recarregue a página.");
    };
    const timer = setInterval(check, 5000);
    document.addEventListener("visibilitychange", check); // back from the bank app
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [charge, cardId]);

  // A payment can still be confirmed after an error. Stops after 5 minutes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one timer per error.
  useEffect(() => {
    if (!pixError || charge || !cardId) return;
    let checks = 60;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      if (checks-- <= 0) return clearInterval(timer);
      const published = await refreshPaid(cardId).catch(() => null);
      if (published?.paid) clearInterval(timer);
    }, 5000);
    return () => clearInterval(timer);
  }, [pixError, charge, cardId]);

  useEffect(() => {
    if (!isEditingSlug) return;
    const frame = requestAnimationFrame(() => {
      slugInputRef.current?.focus();
      slugInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [isEditingSlug]);

  // Another link opened in this same tab only changes the fragment: the page does not load again.
  useEffect(() => {
    const open = () => {
      const next = linkedCard();
      if (next) setNextLink({ link: next, duringCreation: busy === "create" });
    };
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [busy]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: once per link, when nothing is being saved.
  useEffect(() => {
    if (!nextLink || busy) return;
    const { link: next, duringCreation } = nextLink;
    setNextLink(null);
    // A card just published, being paid, that the browser could not save, or with something
    // to tell its owner (a refused edit, a new Pix key) stays on screen.
    // The note under it says where the link went.
    const stay =
      duringCreation ||
      (card !== null && (keysUnsaved || pixChanged || error || isPaying({ card, open: pixOpen, deadline: pixDeadline })));
    if (!card) {
      if (!duringCreation) setError(""); // a refused card still has to say why
    }
    else if (!stay && canLeaveCard()) showCard(null);
    setLink(next);
    setTheme(next.theme ?? FIRST_THEME);
    setMessage(next.message ?? "");
    setTitle(next.title ?? "");
    setSignature(next.signature ?? "");
    setConsent(false); // it was given for other words
  }, [nextLink, busy]);

  /** Puts a card on screen. Null goes back to making a new one. */
  function showCard(next: CreatedCard | null) {
    draftManifestRef.current = next?.manifest ?? null;
    setCard(next);
    setIsDirty(false);
    setAdjusting(false);
    setIsEditingSlug(false);
    setRevisionPrompt("");
    setEditorPassword("");
    setNewPhotoConsent(false);
    setNewPix(NEW_PIX);
    setPixChanged(false);
    setCharge(null);
    setPixError("");
    setPixStarted(false);
    setPixOpen(false);
    setPixDeadline(undefined);
    setError("");
    setAnnouncement("");
  }

  /** The copy in this browser may be old, and an old Pix key on screen misleads: ask the server first. */
  async function openSaved(item: CreatedCard) {
    if (item.id === card?.id) return openDialogRef.current?.close();
    if (!canLeaveCard()) return;
    setBusy("open");
    setOpenError("");
    try {
      const response = await fetch(`/api/cards/${item.id}`);
      if (response.status === 404) {
        forget(item.id);
        throw new Error("Esse cartão já foi apagado.");
      }
      if (!response.ok) throw new Error("Não deu para abrir agora. Tente de novo.");
      const opened = { ...item, ...((await readJson(response)).card as PublicCard) };
      remember(opened);
      showCard(opened);
      openDialogRef.current?.close();
    } catch (cause) {
      const offline = cause instanceof TypeError;
      setOpenError(cause instanceof Error && !offline ? cause.message : "Sem internet. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  function canLeaveCard() {
    return !isDirty || confirm("Sair sem salvar o que você mudou?");
  }

  function remember(next: CreatedCard) {
    const cards = [next, ...savedCards().filter(({ id }) => id !== next.id)];
    setKeysUnsaved(!storeCards(cards));
    setSaved(cards);
  }

  function forget(id: string) {
    const cards = savedCards().filter((item) => item.id !== id);
    setKeysUnsaved(!storeCards(cards));
    setSaved(cards);
  }

  /** "Ver como chega": the page the recipient gets, built here from the form. Nothing is sent. */
  async function showRecipientView() {
    try {
      const view = await import("./preview");
      const shown = CAIXINHA
        ? view.caixinhaShown(caixinha, Boolean(photo))
        : PRO
          ? view.proShown(pro, Boolean(photo))
          : view.themeShown(theme, { message, title, signature }, Boolean(photo));
      // A data URL: the preview has no origin of its own, so it cannot read this page's blobs.
      const photoUrl = photo ? await dataUrl(photo) : new URL(animal, location.href).href;
      const cardLinks = readCardLinks(newLinks);
      const manifest = typeof cardLinks !== "string" && cardLinks.length ? { ...shown.manifest, cardLinks } : shown.manifest;
      setRecipientView({ html: view.previewDocument(manifest, photoUrl, location.origin), ...shown });
      sendEvent("preview_open", SOURCE, {
        kind: view.previewKind(CAIXINHA, PRO, theme),
        content: shown.example ? "example" : "own",
      });
    } catch {
      setError("Não foi possível mostrar o cartão agora. Tente de novo.");
    }
  }

  function markStarted() {
    if (startedRef.current) return;
    startedRef.current = true;
    sendEvent("creator_start", link ? "agente" : SOURCE);
  }

  async function choosePhoto(file: File | undefined, fromAi = false) {
    // Not while the card is being published: the end of this would turn the button on again.
    if (!file || busy !== null) return;
    setError("");
    markStarted();
    // While it opens, the button must not publish the animal in its place.
    setBusy("photo");
    try {
      const optimized = await optimizePhoto(file);
      if (photoPreview) URL.revokeObjectURL(photoPreview);
      if (!photo) setConsent(false); // it did not speak of a photo
      setPhoto(optimized);
      aiPhotoRef.current = fromAi;
      setPhotoPreview(URL.createObjectURL(optimized));
      setAnnouncement("Foto pronta para o cartão.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível abrir essa foto.");
    } finally {
      setBusy(null);
    }
  }

  function backToAnimal() {
    setError("");
    setPhoto(null);
    URL.revokeObjectURL(photoPreview);
    setPhotoPreview("");
    setAnnouncement("O bichinho voltou para o cartão.");
    document.getElementById("photo")?.focus({ preventScroll: true }); // the button goes away
  }

  async function createCard(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const fields = CAIXINHA
      ? caixinhaFields(caixinha)
      : PRO
        ? proFields(pro)
        : phraseLost
        ? "Escreva a sua frase."
        : { theme, message: preview.message, title: preview.title, signature: preview.signature };
    if (typeof fields === "string") return setError(fields);
    const cardLinks = readCardLinks(newLinks);
    if (typeof cardLinks === "string") return setError(cardLinks);
    if (!consent) return setError(`Confirme que você é maior de 18 e pode publicar ${publishing}.`);

    setBusy("create");
    const fragment = location.hash;
    try {
      const image = photo ?? (await animalPhoto(animal));
      const data = new FormData();
      data.set("photo", image, "photo.jpg");
      data.set("picture", photo ? "own" : "animal");
      for (const [name, value] of Object.entries(fields)) data.set(name, value);
      if (cardLinks.length) data.set("cardLinks", JSON.stringify(cardLinks));
      data.set("consent", "yes");
      data.set("from", link ? "agente" : SOURCE);
      const response = await fetch("/api/cards", { method: "POST", body: data });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível criar o cartão.");
      const created = { ...(payload.card as CreatedCard), noPassword: true };
      remember(created);
      showCard(created);
      setAnnouncement("Cartão publicado.");
      if (photo && aiPhotoRef.current) sendEvent("image_used");
      setPhoto(null);
      URL.revokeObjectURL(photoPreview);
      setPhotoPreview("");
      setMessage("");
      setTitle("");
      setCaixinha(NEW_CAIXINHA);
      setPro(NEW_PRO);
      setNewLinks([]);
      setConsent(false);
      // Until here the fragment stays, so that a reload does not lose the words.
      if (link && location.hash === fragment) history.replaceState(null, "", location.pathname + location.search);
      setLink(null);

      try {
        await uploadSocialPreview(created, image);
      } catch (cause) {
        console.warn("Social preview fallback will use the photo", cause);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Algo deu errado.");
    } finally {
      setBusy(null);
    }
  }

  async function openExistingCard(event: React.FormEvent) {
    event.preventDefault();
    setOpenError("");
    const renewing = card !== null && existingUrl.trim() === card.url;
    if (!renewing && !canLeaveCard()) return;
    if (existingPassword.length < 8) {
      setOpenError("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    setBusy("open");
    try {
      const response = await fetch("/api/cards/open", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: existingUrl.trim(), password: existingPassword }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "URL ou senha incorretos.");
      const opened = payload.card as CreatedCard;
      const known = savedCards().find(({ id }) => id === opened.id);
      if (known) {
        const check = await fetch(`/api/cards/${opened.id}/key`, { headers: { "x-edit-token": known.editToken } });
        if (!check.ok) throw new Error("Não deu para abrir agora. Tente de novo.");
        if ((await readJson(check)).permanent) opened.editToken = known.editToken;
      }
      remember(opened);
      if (renewing && opened.id === card.id) {
        // Same card, new key: what was being edited stays on screen.
        setCard((current) => current && {
          ...opened,
          manifest: isDirty ? { ...current.manifest, pix: opened.manifest.pix } : opened.manifest,
        });
        if (!isDirty) draftManifestRef.current = opened.manifest;
        setError("");
        setPixError("");
      } else showCard(opened);
      setExistingPassword("");
      openDialogRef.current?.close();
    } catch (cause) {
      setOpenError(cause instanceof Error ? cause.message : "URL ou senha incorretos.");
    } finally {
      setBusy(null);
    }
  }

  async function reviseCard(event: React.FormEvent) {
    event.preventDefault();
    if (!card || revisionPrompt.trim().length < 4) return;
    if (isDirty) return setError("Salve as mudanças antes de pedir o ajuste.");
    setBusy("revise");
    setAnnouncement("Ajustando o texto…");
    setError("");
    try {
      const response = await fetch(`/api/cards/${card.id}/revisions`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-edit-token": card.editToken },
        body: JSON.stringify({ prompt: revisionPrompt.trim() }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível revisar.");
      const updated: CreatedCard = { ...card, ...(payload.card as PublicCard) };
      draftManifestRef.current = updated.manifest;
      setCard(updated);
      setIsDirty(false);
      setRevisionPrompt("");
      remember(updated);
      setAnnouncement(`Revisão ${updated.revisionCount} publicada.`);
      try {
        await refreshSocialPreview(updated);
      } catch (cause) {
        console.warn("Could not refresh social preview after revision", cause);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível revisar.");
    } finally {
      setBusy(null);
    }
  }

  function updateManifest(patch: Partial<CardManifest>) {
    setCard((current) => {
      if (!current) return current;
      const manifest = {
        ...(draftManifestRef.current ?? current.manifest),
        ...patch,
      };
      draftManifestRef.current = manifest;
      return { ...current, manifest };
    });
    setIsDirty(true);
  }

  /** Only azulejo has the colors of the caixinha and of the dates of the year. */
  function chooseTemplate(template: CardManifest["template"]) {
    const current = draftManifestRef.current?.accent ?? card?.manifest.accent;
    const older = (MODEL_ACCENTS as readonly string[]).includes(current ?? "");
    updateManifest({
      template,
      ...(template === "azulejo" && cardPix && { accent: "caixinha" }),
      ...(template !== "azulejo" && current && !older && { accent: "sun" }),
    });
  }

  function updateTextField(
    field: "occasion" | "title" | "message" | "signature",
    value: string,
  ) {
    const limits = { occasion: 40, title: 60, message: 320, signature: 60 };
    if (!card) return;
    const normalized = field === "message" ? value : value.replace(/\s+/g, " ");
    draftManifestRef.current = {
      ...(draftManifestRef.current ?? card.manifest),
      [field]: normalized.slice(0, limits[field]),
    };
    setIsDirty(true);
  }

  /** The only place that sends a Pix key. Every other save leaves the key of the server alone. */
  function changePix(event: React.FormEvent) {
    event.preventDefault();
    if (!card) return;
    const pix = readPixDraft(newPix);
    if (typeof pix === "string") return setError(pix);
    if (!newPix.name.trim()) return setError("Escreva o nome de quem recebe, como está no banco.");
    void saveCard({ key: pix.key, name: newPix.name.trim() });
  }

  /** The links under the card as typed: they are read (and may be refused) only on save. */
  function changeCardLinks(change: (links: CardLinkItem[]) => CardLinkItem[]) {
    if (!card) return;
    updateManifest({ cardLinks: change((draftManifestRef.current ?? card.manifest).cardLinks ?? []) });
  }

  async function saveCard(pix?: CardManifest["pix"]) {
    if (!card || (!isDirty && !pix)) return;
    const typed = draftManifestRef.current ?? card.manifest;
    const cardLinks = typed.cardLinks && readCardLinks(typed.cardLinks);
    if (typeof cardLinks === "string") return setError(cardLinks);
    // null takes the links off; an empty list would be read as "left out".
    const sent = typed.cardLinks ? { ...typed, cardLinks: cardLinks?.length ? cardLinks : null } : typed;
    draftManifestRef.current = sent;
    setBusy("save");
    setError("");
    try {
      const response = await fetch(`/api/cards/${card.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-edit-token": card.editToken },
        body: JSON.stringify({ manifest: { ...sent, pix } }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível salvar as mudanças.");
      const updated: CreatedCard = { ...card, ...(payload.card as PublicCard) };
      if (pix) {
        setNewPix(NEW_PIX);
        setPixChanged(true);
      }
      if (draftManifestRef.current === sent) {
        draftManifestRef.current = updated.manifest;
        setCard(updated);
        setIsDirty(false);
        setAnnouncement("Mudanças salvas.");
      } else {
        // Edited while saving: keep what is on screen, still waiting to be saved.
        setCard(
          (current) =>
            current && { ...updated, manifest: { ...current.manifest, pix: updated.manifest.pix } },
        );
        setAnnouncement("Mudanças salvas. Falta salvar o que você escreveu depois.");
      }
      remember(updated);

      try {
        await refreshSocialPreview(updated);
      } catch (cause) {
        console.warn("Could not refresh social preview after direct edit", cause);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar as mudanças.");
    } finally {
      setBusy(null);
    }
  }

  /** Same card, same link: only the photo changes, and the framing goes back to the center. */
  async function replacePhoto(file: File | undefined) {
    if (!card || !file || busy !== null) return;
    if (isDirty) return setError("Salve as mudanças antes de trocar a foto.");
    if (!newPhotoConsent) return setError("Confirme que você é maior de 18 e pode publicar esta foto.");
    setBusy("newphoto");
    setError("");
    try {
      const optimized = await optimizePhoto(file);
      const data = new FormData();
      data.set("photo", optimized, "photo.jpg");
      data.set("consent", "yes");
      const response = await fetch(`/api/cards/${card.id}/photo`, {
        method: "PUT",
        headers: { "x-edit-token": card.editToken },
        body: data,
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível trocar a foto. O cartão continua com a anterior.");
      const updated: CreatedCard = { ...card, ...(payload.card as PublicCard) };
      draftManifestRef.current = updated.manifest;
      setCard(updated);
      setIsDirty(false);
      setNewPhotoConsent(false);
      remember(updated);
      setAnnouncement("Foto trocada. O link do cartão continua o mesmo.");
      try {
        await uploadSocialPreview(updated, optimized);
      } catch (cause) {
        console.warn("Could not refresh social preview after photo swap", cause);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível trocar a foto. O cartão continua com a anterior.");
    } finally {
      setBusy(null);
    }
  }

  async function refreshSocialPreview(target: CreatedCard) {
    // Not the photo in the form: that one may already be for the next card.
    const response = await fetch(target.photoUrl);
    if (!response.ok) throw new Error("Could not reload card photo");
    await uploadSocialPreview(target, await response.blob());
  }

  /** Asks the server; nothing in the browser decides what is paid. */
  async function refreshPaid(id: string): Promise<PublicCard | null> {
    const response = await fetch(`/api/cards/${id}`);
    if (!response.ok) return null;
    const published = (await readJson(response)).card as PublicCard;
    const { paid } = published;
    if (!paid && draftManifestRef.current?.finishes) {
      draftManifestRef.current = { ...draftManifestRef.current, finishes: undefined };
    }
    setCard((current) =>
      current?.id === id
        ? {
            ...current,
            paid,
            manifest: {
              ...current.manifest,
              pix: published.manifest.pix,
              ...(!paid && { finishes: undefined }),
            },
          }
        : current,
    );
    // Without a signature the link preview shows the seal in its place.
    if (paid && card?.id === id && !card.paid && !published.manifest.signature && sealGoneRef.current !== id) {
      sealGoneRef.current = id;
      refreshSocialPreview({ ...published, editToken: card.editToken })
        .then(() => {
          const stored = savedCards().find((item) => item.id === id);
          if (stored) remember({ ...stored, paid });
        })
        .catch(() => undefined); // not saved as paid: the next visit tries again
    }
    return published;
  }

  function openPix() {
    if (!card || card.manifest.pix) return;
    setPixStarted(true);
    setPixOpen(true);
    setPixError("");
    setPixCopied(false);
    setError("");
    pixDialogRef.current?.showModal();
    // Without a password, the window asks for one first.
    if (!charge && (pixDeadline || !card.noPassword)) requestPix();
  }

  async function requestPix() {
    if (!card) return;
    setError("");
    setPixError("");
    setPixCopied(false);
    setBusy("pix");
    try {
      const response = await fetch(`/api/cards/${card.id}/pix`, {
        method: "POST",
        headers: { "x-edit-token": card.editToken },
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "O Pix não respondeu. Tente de novo.");
      if (payload.paid) await refreshPaid(card.id);
      else if (payload.brCode && payload.qr && payload.expiresInMs) {
        const deadline = Date.now() + payload.expiresInMs;
        setCharge({ brCode: payload.brCode, qr: payload.qr, deadline });
        setPixDeadline(deadline);
      }
    } catch (cause) {
      setPixError(cause instanceof Error ? cause.message : "O Pix não respondeu. Tente de novo.");
    } finally {
      setBusy(null);
    }
  }

  async function saveEditorPassword(event: React.FormEvent, next?: () => Promise<void>) {
    event.preventDefault();
    if (!card || editorPassword.length < 8) {
      setError("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    setBusy("password");
    setError("");
    try {
      const response = await fetch(`/api/cards/${card.id}/password`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-edit-token": card.editToken },
        body: JSON.stringify({ password: editorPassword }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível salvar a senha.");
      setEditorPassword("");
      setCard((current) => current && { ...current, noPassword: undefined });
      const stored = savedCards().find(({ id }) => id === card.id);
      if (stored) remember({ ...stored, noPassword: undefined });
      setAnnouncement("Senha salva.");
      await next?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar a senha.");
    } finally {
      setBusy(null);
    }
  }

  async function copyLink() {
    if (!card) return;
    try {
      await navigator.clipboard.writeText(card.url);
      setAnnouncement(LINK_COPIED);
    } catch {
      setError(`Não deu para copiar. O link é ${card.url}`);
    }
  }

  const promptKind: AgentPromptKind = CAIXINHA ? "caixinha" : PRO ? "profissional" : theme === "natal" ? "natal" : "normal";

  async function copyAgentPrompt() {
    sendEvent("agent_prompt_copy", SOURCE, { kind: promptKind });
    try {
      await navigator.clipboard.writeText(agentPrompt(promptKind, location.origin));
      setPromptCopy("copied");
      window.setTimeout(() => setPromptCopy((state) => (state === "copied" ? null : state)), 4000);
    } catch {
      setPromptCopy("blocked");
    }
  }

  async function saveSlug(event: React.FormEvent) {
    event.preventDefault();
    if (!card || !slugDraft.trim()) return;
    setBusy("slug");
    setError("");
    try {
      const response = await fetch(`/api/cards/${card.id}/slug`, {
        method: "PUT",
        headers: { "content-type": "application/json", "x-edit-token": card.editToken },
        body: JSON.stringify({ slug: slugDraft.trim() }),
      });
      const payload = await readJson(response);
      if (!response.ok) throw new Error(payload.error ?? "Não foi possível mudar a URL.");
      const updated: CreatedCard = { ...card, ...(payload.card as PublicCard) };
      setCard(
        (current) => current && { ...updated, manifest: { ...current.manifest, pix: updated.manifest.pix } },
      );
      remember(updated);
      setSlugDraft(updated.slug);
      setIsEditingSlug(false);
      setAnnouncement("URL atualizada.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível mudar a URL.");
    } finally {
      setBusy(null);
    }
  }

  async function deleteCard() {
    if (!card) return;
    const extras = card.paid ? " Os extras que você pagou também se perdem." : "";
    if (!confirm(`Apagar este cartão e a imagem permanentemente?${extras}`)) return;
    setBusy("delete");
    setError("");
    try {
      const response = await fetch(`/api/cards/${card.id}`, {
        method: "DELETE",
        headers: { "x-edit-token": card.editToken },
      });
      const payload = await readJson(response);
      // Already gone is as good as deleted: it must not stay in the list.
      if (!response.ok && response.status !== 404) {
        throw new Error(payload.error ?? "Não foi possível apagar.");
      }
      forget(card.id);
      showCard(null);
      setAnnouncement("Cartão e imagem apagados.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível apagar.");
    } finally {
      setBusy(null);
    }
  }

  const passwordForm = (submit: string, next?: () => Promise<void>) => (
    <form className="revision" onSubmit={(event) => saveEditorPassword(event, next)}>
      <label>
        <span>Nova senha</span>
        <input
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          placeholder="Mínimo de 8 caracteres"
          value={editorPassword}
          onChange={(event) => setEditorPassword(event.target.value)}
        />
      </label>
      <button type="submit" disabled={busy !== null || editorPassword.length < 8}>
        {busy === "password" ? "Salvando…" : submit}
      </button>
    </form>
  );

  const openWithPassword = (className?: string) => (
    <button
      className={className}
      type="button"
      onClick={() => {
        pixDialogRef.current?.close();
        setExistingUrl(card?.url ?? "");
        setOpenError("");
        openDialogRef.current?.showModal();
      }}
    >
      Abrir com a senha
    </button>
  );

  return (
    <>
      <div className="wall" aria-hidden="true" />
      <header className="site-header">
        <a className="wordmark" href="/" aria-label="holocard, página inicial" onClick={() => keepPixVisit(null)}>
          holocard <span>✦</span>
        </a>
        <button
          className="header-open"
          type="button"
          onClick={() => {
            setOpenError("");
            openDialogRef.current?.showModal();
          }}
        >
          {saved.length > 0 ? "Meus cartões" : "Abrir cartão"}
        </button>
      </header>

      {recipientView ? (
        <dialog
          className="recipient-dialog"
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          aria-labelledby="recipient-title"
          onClose={() => setRecipientView(null)}
        >
          <div className="recipient-bar">
            <div>
              <h2 id="recipient-title">Assim chega para quem recebe</h2>
              {recipientView.example || recipientView.fakePix ? (
                <p>
                  {recipientView.example
                    ? "Um exemplo, com nomes e dados inventados. Preencha o formulário para ver o seu."
                    : "O Pix deste QR code é de exemplo. Preencha a sua chave e o nome de quem recebe para ver o seu."}
                </p>
              ) : null}
            </div>
            <button
              className="dialog-close"
              type="button"
              aria-label="Fechar e voltar a editar"
              onClick={(event) => event.currentTarget.closest("dialog")?.close()}
            >
              ×
            </button>
          </div>
          <iframe ref={recipientFrame} title="Cartão como chega para quem recebe" sandbox="allow-scripts" allow="accelerometer; gyroscope" srcDoc={recipientView.html} />
        </dialog>
      ) : null}

      <dialog className="open-card-dialog" ref={openDialogRef} aria-labelledby="open-title">
        <form onSubmit={openExistingCard}>
          <div className="dialog-heading">
            <div>
              <h2 id="open-title">{saved.length > 0 ? "Meus cartões" : "Abrir cartão"}</h2>
            </div>
            <button
              className="dialog-close"
              type="button"
              aria-label="Fechar"
              onClick={() => openDialogRef.current?.close()}
            >
              ×
            </button>
          </div>
          {saved.length > 0 ? (
            <>
              <ul className="saved-cards">
                {saved.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => openSaved(item)}
                    >
                      <img src={item.photoUrl} alt="" loading="lazy" />
                      <span>
                        <strong>{item.manifest.title}</strong>
                        {item.manifest.message}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="dialog-note">Feito em outro aparelho? Abra com o link e a senha.</p>
            </>
          ) : (
            <p className="dialog-note">Use o link e a senha do cartão.</p>
          )}
          <label className="field">
            <span>Link do cartão</span>
            <input
              type="url"
              required
              placeholder="https://holocard.page/seu-cartao"
              value={existingUrl}
              onChange={(event) => setExistingUrl(event.target.value)}
            />
          </label>
          <label className="field">
            <span>Senha</span>
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              autoComplete="current-password"
              value={existingPassword}
              onChange={(event) => setExistingPassword(event.target.value)}
            />
          </label>
          {openError ? <p className="dialog-error">{openError}</p> : null}
          <button className="primary-button wide" type="submit" disabled={busy !== null}>
            {busy === "open" ? "Abrindo…" : "Abrir"}
          </button>
        </form>
      </dialog>

      <dialog className="open-card-dialog" ref={pixDialogRef} aria-labelledby="pix-title" onClose={() => setPixOpen(false)}>
        <div className="pix-panel">
          <div className="dialog-heading">
            <div>
              <p>Pix de {price}</p>
              <h2 id="pix-title">{card?.paid ? "Pix confirmado!" : "Deixe o cartão sem o selo."}</h2>
            </div>
            <button
              className="dialog-close"
              type="button"
              aria-label="Fechar"
              onClick={() => pixDialogRef.current?.close()}
            >
              ×
            </button>
          </div>
          {card?.paid ? (
            <>
              <p role="status">
                O selo saiu e os acabamentos estão liberados neste cartão. Quem abriu o link há pouco
                pode levar até 5 minutos para ver a mudança.
              </p>
              {card.noPassword ? (
                <>
                  <p>{KEEP_ACCESS}</p>
                  {passwordForm("Salvar senha")}
                </>
              ) : null}
              <button
                className="primary-button wide"
                type="button"
                onClick={() => {
                  pixDialogRef.current?.close();
                  if (adjustRef.current) adjustRef.current.open = true;
                }}
              >
                Escolher os acabamentos
              </button>
            </>
          ) : charge ? (
            <>
              <img className="pix-qr" src={charge.qr} alt="QR code do Pix" />
              <button
                className="primary-button wide"
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(charge.brCode).then(
                    () => setPixCopied(true),
                    () => setPixError("Não deu para copiar. Toque no código e copie por lá."),
                  );
                }}
              >
                {pixCopied ? "Copiado! Agora cole no app do banco" : "Copiar código do Pix"}
              </button>
              <input
                className="pix-code"
                readOnly
                aria-label="Código do Pix copia e cola"
                value={charge.brCode}
                onFocus={(event) => event.target.select()}
              />
              <p className="pix-wait" role="status">
                Esperando o pagamento. A confirmação aparece aqui sozinha.
              </p>
            </>
          ) : busy === "pix" ? (
            <p role="status">Gerando seu Pix…</p>
          ) : card?.noPassword && !pixDeadline && !pixError ? (
            <>
              <p>
                <strong>Antes de pagar, crie uma senha.</strong> {KEEP_ACCESS}
              </p>
              {passwordForm("Salvar e ir para o Pix", requestPix)}
              <button className="skip-button" type="button" onClick={requestPix} disabled={busy !== null}>
                Pular e ir para o Pix
              </button>
            </>
          ) : null}
          {error ? (
            <p className="dialog-error" role="alert">
              {error}
            </p>
          ) : null}
          {card?.paid ? null : (
            <small>
              Também libera neve animada e moldura especial neste cartão, uma vez só. Veja os{" "}
              <a href="/termos" target="_blank" rel="noopener">
                termos
              </a>{" "}
              e o{" "}
              <a href="/reembolso" target="_blank" rel="noopener">
                reembolso em até 7 dias
              </a>
              .
            </small>
          )}
          {pixError && !card?.paid ? (
            <p className="dialog-error" role="alert">
              {pixError}
            </p>
          ) : null}
          {pixError && !charge && !card?.paid && busy !== "pix" ? (
            pixError === INVALID_KEY ? (
              openWithPassword("primary-button wide")
            ) : (
              <button className="primary-button wide" type="button" onClick={requestPix}>
                Tentar de novo
              </button>
            )
          ) : null}
        </div>
      </dialog>

      <main>
        {card ? (
          <section
            key={card.id}
            className="screen is-result"
            ref={resultRef}
            tabIndex={-1}
            aria-labelledby="result-title"
          >
            <div className="screen-copy">
              <h1 id="result-title">
                {card.manifest.pix
                  ? "Sua caixinha está pronta."
                  : card.manifest.links
                    ? "Seu cartão profissional está pronto."
                    : "Seu cartão está pronto."}
              </h1>
            </div>

            <div className={`screen-card${adjusting ? " is-adjusting" : ""}`} ref={cardRef}>
              {/* The revision replaces the text, so nothing here can be edited until it arrives. */}
              <div inert={busy === "revise"}>
                <HoloCard
                  manifest={card.manifest}
                  photoUrl={card.photoUrl}
                  paid={card.paid}
                  editable={adjusting}
                  onFieldChange={updateTextField}
                  onPhotoPositionChange={(x, y) =>
                    updateManifest({ photoPositionX: x, photoPositionY: y })
                  }
                />
              </div>
              {adjusting ? <p>Toque no texto para escrever. Arraste a imagem para reposicionar.</p> : null}
            </div>

            <div className="screen-controls">
              <div className="share-bar">
                {busy === "create" || busy === "save" || busy === "revise" ? (
                  <span className="whatsapp-button" aria-disabled="true">
                    {busy === "revise" ? "Ajustando o texto…" : "Preparando o link…"}
                  </span>
                ) : isDirty && !error ? (
                  <button className="whatsapp-button" type="button" onClick={() => saveCard()}>
                    Salvar para mandar no WhatsApp
                  </button>
                ) : (
                  <a
                    className="whatsapp-button"
                    href={whatsappUrl(
                      card.manifest.pix
                        ? caixinhaShareText(card.manifest.title, card.url)
                        : card.manifest.links
                          ? proShareText(card.manifest.title, card.manifest.occasion, card.url)
                          : `Fiz um cartão para você ✨ Abre no celular e mexe o aparelho que ele brilha: ${card.url}`,
                    )}
                    target="_blank"
                    rel="noopener"
                    onClick={() => sendEvent("share_whatsapp", "editor")}
                  >
                    {isDirty ? "Mandar a última versão salva" : "Mandar no WhatsApp"}
                  </a>
                )}
                <button className="text-link" type="button" onClick={copyLink}>
                  {announcement === LINK_COPIED ? LINK_COPIED : "Copiar link"}
                </button>
                <a className="text-link" href={card.url} target="_blank" rel="noreferrer">
                  Ver o cartão
                </a>
                <button
                  className="text-link"
                  type="button"
                  disabled={busy !== null}
                  onClick={() => {
                    if (canLeaveCard()) showCard(null);
                  }}
                >
                  Fazer outro
                </button>
                {price && !card.paid && !cardPix ? (
                  <button className="seal-link" type="button" onClick={openPix} disabled={busy !== null}>
                    {charge ? "Ver o Pix que está esperando" : `Tirar o selo “holocard ✦” por ${price}`}
                  </button>
                ) : null}
              </div>

              {link ? (
                <p className="screen-note" role="status">Um cartão novo chegou pelo link. Toque em “Fazer outro” para ver.</p>
              ) : null}

              {error ? (
                <p className="error-message" role="alert">
                  {error}
                  {error === INVALID_KEY ? <> {openWithPassword()}</> : isDirty ? (
                    <>
                      {" "}
                      O que você mudou ainda não está no cartão.{" "}
                      <button type="button" onClick={() => saveCard()} disabled={busy !== null}>
                        Salvar de novo
                      </button>
                    </>
                  ) : null}
                </p>
              ) : null}

              {cardPix ? (
                <>
                  <p className="screen-note">
                    Pix do cartão, {PIX_KEY_LABELS[cardPix.kind]}: <strong>{formatPixKey(cardPix)}</strong>. Quem
                    recebe: <strong>{card.manifest.pix?.name}</strong>. Abra “Ver o cartão” e teste o Pix antes de
                    mandar.
                  </p>
                  <p className="pix-read" role="status">
                    {pixChanged
                      ? "Chave trocada. Quem abrir o link ainda pode ver a antiga por até 5 minutos. Espere um pouco antes de mandar."
                      : null}
                  </p>
                  <details className="drawer">
                    <summary>Trocar a chave Pix</summary>
                    <form className="drawer-panel" onSubmit={changePix}>
                      <PixFields draft={newPix} onChange={setNewPix} />
                      <button className="primary-button wide" type="submit" disabled={busy !== null}>
                        {busy === "save" ? "Salvando…" : "Salvar a chave nova"}
                      </button>
                    </form>
                  </details>
                </>
              ) : null}

              {/* Already open when the access is sure to be lost, or when losing it leaves a wrong Pix key up. */}
              <details className="drawer" open={(card.noPassword && (keysUnsaved || isCaixinha)) || undefined}>
                <summary>{card.noPassword ? "Criar uma senha" : "Trocar a senha"}</summary>
                <div className="drawer-panel">{passwordForm("Salvar senha")}</div>
              </details>
              <p className="screen-note">
                {!card.noPassword
                  ? "Com o link e a senha, você edita este cartão em qualquer aparelho."
                  : keysUnsaved
                    ? "Este navegador não deixou guardar o cartão. Crie uma senha antes de sair desta página, ou você não vai mais conseguir editar nem apagar."
                    : isCaixinha
                      ? <><strong>Crie uma senha</strong> {KEEP_CAIXINHA}</>
                      : KEEP_ACCESS}
              </p>

              <details
                className="drawer"
                ref={adjustRef}
                onToggle={(event) => {
                  setAdjusting(event.currentTarget.open);
                  if (event.currentTarget.open) cardRef.current?.scrollIntoView({ block: "nearest" });
                }}
              >
                <summary>Ajustar</summary>
                <div className="editor-controls drawer-panel" inert={busy === "revise"}>
                <div className="editor-savebar">
                  <label className="template-select">
                    <span>Modelo</span>
                    <select
                      value={card.manifest.template}
                      aria-label="Modelo do cartão"
                      onChange={(event) =>
                        chooseTemplate(event.target.value as CardManifest["template"])
                      }
                    >
                      {/* The page of a cartão profissional is made for azulejo. */}
                      {CARD_TEMPLATES.filter((template) => !card.manifest.links || template === "azulejo").map((template) => (
                        <option key={template} value={template}>
                          {TEMPLATE_LABELS[template]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => saveCard()}
                    disabled={!isDirty || busy !== null}
                  >
                    {busy === "save" ? "Salvando…" : "Salvar mudanças"}
                  </button>
                </div>

                <div className="visual-control-grid">
                <div className="control-group">
                  <span className="control-title">Foto</span>
                  <label className="consent">
                    <input
                      type="checkbox"
                      checked={newPhotoConsent}
                      onChange={(event) => setNewPhotoConsent(event.target.checked)}
                    />
                    <span>Sou maior de 18 e posso publicar a nova foto.</span>
                  </label>
                  <div className="photo-position-actions">
                    <small>JPG, PNG ou WebP, até 8 MB. O link continua o mesmo.</small>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() =>
                        newPhotoConsent
                          ? newPhotoRef.current?.click()
                          : setError("Confirme que você é maior de 18 e pode publicar esta foto.")
                      }
                    >
                      {busy === "newphoto" ? "Trocando…" : "Trocar foto"}
                    </button>
                    <input
                      ref={newPhotoRef}
                      type="file"
                      hidden
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) => {
                        replacePhoto(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </div>
                </div>

                <div className="control-group">
                  <div className="control-label">
                    <span>Altura da imagem</span>
                    <output>{photoHeightLabel}</output>
                  </div>
                  {azulejo ? (
                    <input
                      className="photo-height-control"
                      type="range"
                      min="0"
                      max="3"
                      aria-label="Altura da imagem"
                      aria-valuetext={photoHeightLabel}
                      value={askedRows(card.manifest) === "auto" ? 0 : photoRows(card.manifest) - 2}
                      onChange={(event) =>
                        updateManifest({ photoHeight: [56, 42, 55, 68][Number(event.target.value)] })
                      }
                    />
                  ) : (
                    <input
                      className="photo-height-control"
                      type="range"
                      min="42"
                      max="68"
                      value={card.manifest.photoHeight}
                      onChange={(event) => updateManifest({ photoHeight: Number(event.target.value) })}
                    />
                  )}
                  <div className="photo-position-actions">
                    <small>Arraste a imagem no cartão para reposicionar.</small>
                    <button
                      type="button"
                      onClick={() => updateManifest({ photoPositionX: 50, photoPositionY: 50 })}
                    >
                      Centralizar
                    </button>
                  </div>
                </div>

                <div className="control-group">
                  <span className="control-title">Cor do cartão</span>
                  <div className="theme-swatches" role="radiogroup" aria-label="Cor do cartão">
                      {CARD_ACCENTS.filter(
                        (accent) =>
                          accent !== "custom" &&
                          (accent === "caixinha"
                            ? azulejo && cardPix
                            : azulejo || (MODEL_ACCENTS as readonly string[]).includes(accent)),
                      ).map((accent) => (
                      <label
                        key={accent}
                        className="theme-swatch"
                        data-accent={accent}
                        data-selected={card.manifest.accent === accent}
                        style={azulejo ? swatch(accent) : undefined}
                      >
                        <input
                          className="theme-radio"
                          type="radio"
                          name="card-theme"
                          value={accent}
                          checked={card.manifest.accent === accent}
                          onChange={() => updateManifest({ accent })}
                        />
                        <span className="sr-only">{ACCENT_LABELS[accent]}</span>
                      </label>
                    ))}
                      <label
                        className="custom-color-picker"
                        data-selected={card.manifest.accent === "custom"}
                        title="Cor personalizada"
                      >
                        <input
                          type="color"
                          value={card.manifest.customColor}
                          aria-label="Cor personalizada"
                          onChange={(event) =>
                            updateManifest({
                              accent: "custom",
                              customColor: event.target.value,
                            })
                          }
                        />
                        <span aria-hidden="true">+</span>
                      </label>
                  </div>
                </div>
                </div>

                {/* An azulejo card has tiles in their place. */}
                {azulejo ? null : (<div className="visual-control-grid">
                <div className="control-group">
                  <span className="control-title">Borda</span>
                  <div className="visual-options" role="radiogroup" aria-label="Borda do cartão">
                    {CARD_FRAMES.map((frame) => (
                      <label
                        key={frame}
                        className="visual-option"
                        data-selected={card.manifest.frame === frame}
                      >
                        <input
                          className="theme-radio"
                          type="radio"
                          name="card-frame"
                          value={frame}
                          checked={card.manifest.frame === frame}
                          onChange={() => updateManifest({ frame })}
                        />
                        <span className="frame-preview" data-frame={frame} aria-hidden="true" />
                        <span>{FRAME_LABELS[frame]}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="control-group">
                  <span className="control-title">Padrão do fundo</span>
                  <div className="visual-options" role="radiogroup" aria-label="Padrão do fundo">
                    {CARD_PATTERNS.map((pattern) => (
                      <label
                        key={pattern}
                        className="visual-option"
                        data-selected={card.manifest.pattern === pattern}
                      >
                        <input
                          className="theme-radio"
                          type="radio"
                          name="card-pattern"
                          value={pattern}
                          checked={card.manifest.pattern === pattern}
                          onChange={() => updateManifest({ pattern })}
                        />
                        <span className="pattern-preview" data-pattern={pattern} aria-hidden="true" />
                        <span>{PATTERN_LABELS[pattern]}</span>
                      </label>
                    ))}
                  </div>
                </div>
                </div>)}

                {card.paid ? (
                  <div className="control-group">
                    <span className="control-title">Acabamentos extras</span>
                    <div className="visual-options">
                      {CARD_FINISHES.map((finish) => {
                        const chosen = card.manifest.finishes ?? [];
                        const selected = chosen.includes(finish);
                        return (
                          <label key={finish} className="finish-option" data-selected={selected}>
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() =>
                                updateManifest({
                                  finishes: CARD_FINISHES.filter((item) =>
                                    item === finish ? !selected : chosen.includes(item),
                                  ),
                                })
                              }
                            />
                            <span>{FINISH_LABELS[finish]}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : price && !cardPix ? (
                  <div className="control-group pix-offer">
                    <span className="control-title">Extras deste cartão</span>
                    <p>
                      Sem o selo “holocard ✦”, com neve animada e moldura especial. {price}, uma vez só.
                      Seu cartão continua grátis se você não quiser.
                    </p>
                    <button className="primary-button" type="button" onClick={openPix} disabled={busy !== null}>
                      Liberar com Pix
                    </button>
                    <small>
                      Veja os{" "}
                      <a href="/termos" target="_blank" rel="noopener">
                        termos
                      </a>{" "}
                      e o{" "}
                      <a href="/reembolso" target="_blank" rel="noopener">
                        reembolso em até 7 dias
                      </a>
                      .
                    </small>
                  </div>
                ) : null}

                <fieldset className="control-group publish-controls card-links-editor">
                  <legend className="control-title">Links embaixo do cartão</legend>
                  <small>{LINKS_HELP}</small>
                  <CardLinksEditor
                    links={card.manifest.cardLinks ?? []}
                    onChange={(links) => changeCardLinks(() => links)}
                  />
                </fieldset>

                <div className="control-group publish-controls">
                  <span className="control-title">Endereço do cartão</span>
                  {isEditingSlug ? (
                    <form className="slug-editor" onSubmit={saveSlug}>
                      <label>
                        <span>holocard.page/</span>
                        <input
                          ref={slugInputRef}
                          value={slugDraft}
                          maxLength={100}
                          aria-label="Parte editável da URL"
                          onChange={(event) => setSlugDraft(event.target.value)}
                        />
                      </label>
                      <div>
                        <button type="submit" disabled={busy !== null || !slugDraft.trim()}>
                          {busy === "slug" ? "Salvando…" : "Salvar URL"}
                        </button>
                        <button
                          className="slug-cancel"
                          type="button"
                          onClick={() => setIsEditingSlug(false)}
                        >
                          Cancelar
                        </button>
                      </div>
                      <small>
                        {cardPix
                          ? "O site põe letras e números sorteados no fim, para ninguém conseguir usar o endereço da sua caixinha."
                          : "Um endereço curto é mais fácil de adivinhar por quem não recebeu o link."}
                      </small>
                    </form>
                  ) : (
                    <div className="published-url-row">
                      <a href={card.url} target="_blank" rel="noreferrer">
                        {card.url.replace(/^https?:\/\//, "")}
                      </a>
                      <button
                        className="slug-edit-button"
                        type="button"
                        aria-label="Editar URL"
                        onClick={() => {
                          setSlugDraft(cardPix ? card.slug.replace(/-[0-9a-f]{8}$/, "") : card.slug);
                          setIsEditingSlug(true);
                        }}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path d="m4 16.5-.8 4.3 4.3-.8L18.8 8.7l-3.5-3.5L4 16.5Zm13-13 3.5 3.5 1.1-1.1a1.7 1.7 0 0 0 0-2.4l-1.1-1.1a1.7 1.7 0 0 0-2.4 0L17 3.5Z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>

                <details className="editor-disclosure">
                  <summary>
                    <span>Reescrever com IA</span>
                    <small>{2 - card.revisionCount} restantes</small>
                  </summary>
                <form className="revision" onSubmit={reviseCard}>
                  <label>
                    <span>O que você quer mudar?</span>
                    <input
                      value={revisionPrompt}
                      maxLength={400}
                      disabled={card.revisionCount >= 2}
                      placeholder="Ex.: deixa mais carinhoso e encurta o título"
                      onChange={(event) => setRevisionPrompt(event.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy !== null || card.revisionCount >= 2 || revisionPrompt.length < 4}
                  >
                    {busy === "revise" ? "Ajustando…" : `Usar revisão (${2 - card.revisionCount})`}
                  </button>
                </form>
                </details>

                <button className="delete-button" type="button" onClick={deleteCard} disabled={busy !== null}>
                  {busy === "delete" ? "Apagando…" : "Apagar cartão e imagem"}
                </button>
                </div>
              </details>
            </div>
          </section>
        ) : (
          <form className="screen" onSubmit={createCard} noValidate inert={busy === "create"}>
            <div className="screen-copy">
              {CAIXINHA ? (
                <>
                  <h1>Sua caixinha de fim de ano, com o seu Pix.</h1>
                  <p>
                    Um cartão com o seu recado e, se quiser, a sua foto, para mandar no WhatsApp. É grátis, e o Pix cai
                    direto na sua conta.
                  </p>
                </>
              ) : PRO ? (
                <>
                  <h1>Seu cartão profissional, com os seus contatos.</h1>
                  <p>
                    Um link para mandar no WhatsApp: abre direto no cartão, com botões para chamar no zap, ligar, ver
                    o Instagram ou o endereço. É grátis.
                  </p>
                </>
              ) : (
                <>
                  {/* Always three lines, whatever the theme: the name shrinks instead of wrapping, so nothing below moves. */}
                  <h1 className="headline-themed">
                    Faça um cartão <br />
                    <span style={{ "--chars": CARD_THEMES[theme].name.length + 3 } as CSSProperties}>
                      de {CARD_THEMES[theme].name}
                    </span>
                    <br />
                    que brilha.
                  </h1>
                  {phraseLost ? (
                    <p className="error-message" role="alert">
                      A frase que veio no link passa de 320 caracteres. Escreva uma mais curta.
                    </p>
                  ) : null}
                  <p>
                    {link?.title || link?.message || link?.signature
                      ? "O texto já veio no link. Confira e, se quiser, ponha a sua foto."
                      : "Sua foto ou um bichinho, sua frase, direto no zap. É grátis."}
                  </p>
                </>
              )}
              {promptCopy === "blocked" ? (
                <label className="field agent-field">
                  <span>Copie e cole no Claude, Codex ou no seu agente</span>
                  <textarea
                    readOnly
                    autoFocus
                    rows={5}
                    value={agentPrompt(promptKind, location.origin)}
                    onFocus={(event) => event.target.select()}
                  />
                </label>
              ) : (
                <button
                  className="agent-button"
                  type="button"
                  onClick={copyAgentPrompt}
                  data-copied={promptCopy === "copied" || undefined}
                >
                  <span className="agent-mark" aria-hidden="true">
                    {promptCopy === "copied" ? "✓" : "✦"}
                  </span>
                  <span aria-live="polite">
                    {promptCopy === "copied" ? "Copiado! Cole no seu agente" : "Fazer com o Claude ou Codex"}
                  </span>
                </button>
              )}
            </div>

            <div className="screen-card">
              <HoloCard
                manifest={preview}
                photoUrl={photoPreview || animal}
                photoInputId={photo ? undefined : "photo"}
              />
              <button className="preview-button" type="button" onClick={showRecipientView}>
                Ver como chega
              </button>
              {photo ? (
                <p>
                  <button className="text-link" type="button" onClick={backToAnimal} disabled={busy !== null}>
                    Tirar a foto e usar o bichinho
                  </button>
                </p>
              ) : (
                <p className="photo-hint">Com a sua foto fica mais especial. Sem ela, vai este bichinho.</p>
              )}
              {CAIXINHA ? <p>Embaixo do cartão vão o botão “Copiar Pix” e o QR code.</p> : null}
              {PRO ? <ProLinksPreview draft={pro} cardLinks={newLinks} /> : null}
            </div>

            <div className="screen-controls">
              <div className="panel">
              <label className="photo-input">
                {photoPreview ? (
                  <img src={photoPreview} alt="" />
                ) : (
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <path className="ground" d="M0 0H100V100H0Z" />
                    <path className="shape" d="M68 14A17 17 0 1 1 67.9 14ZM0 100V62L34 34L100 100Z" />
                  </svg>
                )}
                <strong>{photo ? "Trocar a foto" : "Escolher a foto"}</strong>
                <input
                  id="photo"
                  type="file"
                  aria-label={photo ? "Trocar a foto" : "Escolher a foto"}
                  aria-describedby="photo-help"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => {
                    choosePhoto(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <small id="photo-help">
                  {photo
                    ? "O enquadramento dá para ajustar depois."
                    : "Se quiser. JPG, PNG ou WebP, até\u00a08\u00a0MB"}
                </small>
              </label>
              {imagePacks ? (
                <AiImages
                  packs={imagePacks}
                  selling={imageSales}
                  onOffer={() => sendEvent("image_offer")}
                  onUse={(file) => choosePhoto(file, true)}
                />
              ) : null}

              {CAIXINHA ? (
                <CaixinhaFields
                  draft={caixinha}
                  onChange={(draft) => {
                    markStarted();
                    setCaixinha(draft);
                  }}
                />
              ) : PRO ? (
                <ProFields
                  draft={pro}
                  onChange={(draft) => {
                    markStarted();
                    setPro(draft);
                  }}
                />
              ) : (
                <>
              <label className="field phrase">
                <span>Sua frase</span>
                <textarea
                  value={message}
                  maxLength={320}
                  rows={2}
                  placeholder={CARD_THEMES[theme].example}
                  aria-describedby="phrase-help"
                  onChange={(event) => {
                    markStarted();
                    setMessage(event.target.value);
                  }}
                />
                <small id="phrase-help">
                  {message.length > 240
                    ? `${message.length}/320`
                    : message.trim() || phraseLost
                      ? null
                      : "Se não escrever nada, vai esta."}
                </small>
              </label>

              <fieldset className="themes">
                <legend>Tema</legend>
                {THEMES.map(([id, look]) => (
                  <label key={id} className="theme-card">
                    <input
                      className="theme-radio"
                      type="radio"
                      name="theme"
                      value={id}
                      checked={theme === id}
                      onChange={() => setTheme(id)}
                    />
                    <MiniCard
                      manifest={themedManifest(id, { message: look.example })}
                      photoUrl={photoPreview || themePhoto(id, "-160")}
                    />
                    {look.label}
                  </label>
                ))}
              </fieldset>

              <details className="drawer">
                <summary>Assinar e trocar o título (opcional)</summary>
                <div className="drawer-fields">
                  <label className="field">
                    <span>Quem assina</span>
                    <input
                      value={signature}
                      maxLength={60}
                      placeholder="Ex.: Com carinho, Ju"
                      onChange={(event) => setSignature(event.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>Título</span>
                    <input
                      value={title}
                      maxLength={60}
                      placeholder={CARD_THEMES[theme].title}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  </label>
                </div>
              </details>
                </>
              )}

              <details className="drawer card-links-drawer" open={newLinks.length > 0 || undefined}>
                <summary>Links embaixo do cartão (opcional)</summary>
                <fieldset className="card-links-fields">
                  <legend className="sr-only">Links embaixo do cartão</legend>
                  <small>{LINKS_HELP}</small>
                  <CardLinksEditor
                    links={newLinks}
                    onChange={(links) => {
                      markStarted();
                      setNewLinks(links);
                    }}
                  />
                </fieldset>
              </details>

              <label className="consent">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>Sou maior de 18 e posso publicar {publishing}.</span>
              </label>
              {error ? (
                <p className="error-message" role="alert">
                  {error}
                </p>
              ) : null}
              <button className="primary-button wide" type="submit" disabled={busy !== null}>
                {busy === "create"
                  ? "Criando o cartão…"
                  : CAIXINHA
                    ? "Criar minha caixinha"
                    : PRO
                      ? "Criar meu cartão profissional"
                      : "Criar meu cartão"}
              </button>
              </div>
              <p className="screen-note">
                A {picture} {CAIXINHA ? "e o Pix ficam públicos" : PRO ? "e os contatos ficam públicos" : "fica pública"} para quem tiver o link. Antes,
                uma IA confere a {picture} e o texto.
              </p>
            </div>
          </form>
        )}
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </main>

      <footer>
        <a
          className="deco-link"
          href="https://decocms.com/?utm_source=holocard&utm_medium=footer&utm_campaign=holocard"
          target="_blank"
          rel="noopener"
        >
          construído com carinho pelo time <b>decocms.com</b> <i aria-hidden="true">→</i>
        </a>
        <a href={CAIXINHA ? "/" : "/caixinha"} onClick={() => keepPixVisit(null)}>
          {CAIXINHA ? "Fazer um cartão de Natal ou de outra data" : "Caixinha de fim de ano com o seu Pix"}
        </a>
        <a href={PRO ? "/" : "/profissional"} onClick={() => keepPixVisit(null)}>
          {PRO ? "Fazer um cartão de Natal ou de outra data" : "Cartão profissional com os seus contatos"}
        </a>
        {price ? (
          <nav className="legal-links" aria-label="Informações legais">
            <a href="/termos">Termos</a>
            <a href="/privacidade">Privacidade</a>
            <a href="/reembolso">Reembolso</a>
          </nav>
        ) : null}
        <a href="https://github.com/decocms/holocard" target="_blank" rel="noreferrer">
          Código aberto no GitHub
        </a>
        <a href="https://poke-holo.simey.me/" target="_blank" rel="noreferrer">
          Efeito baseado no trabalho de poke-holo
        </a>
      </footer>
    </>
  );
}

const swatch = (accent: CardManifest["accent"]) => {
  const { "--deep": deep, "--hot": hot } = azulejoVars({ accent, customColor: "" });
  return { background: `linear-gradient(135deg, ${hot} 50%, ${deep} 50%)` };
};

interface ApiPayload {
  error?: string;
  card?: unknown;
  deleted?: boolean;
  enabled?: boolean;
  priceCents?: number;
  imagePacks?: typeof IMAGE_PACKS;
  imageSales?: boolean;
  paid?: boolean;
  brCode?: string;
  qr?: string;
  expiresInMs?: number;
  permanent?: boolean;
}

async function readJson(response: Response): Promise<ApiPayload> {
  return (await response.json().catch(() => ({}))) as ApiPayload;
}

/** The animal goes the same way as a photo: JPEG, checked, and stored with the card. */
async function animalPhoto(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Não foi possível abrir a imagem do cartão. Tente de novo.");
  return optimizePhoto(await response.blob());
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function optimizePhoto(file: Blob): Promise<Blob> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Use uma imagem JPG, PNG ou WebP.");
  }
  if (file.size > 8 * 1024 * 1024) throw new Error("A foto deve ter no máximo 8 MB.");
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu processar a foto.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new Error("Não foi possível otimizar a foto.");
  return blob;
}

async function createSocialPreview(photo: Blob, { manifest, paid }: CreatedCard): Promise<Blob> {
  const bitmap = await createImageBitmap(photo);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");

  if (manifest.template === "azulejo") {
    await drawAzulejoPreview(context, bitmap, manifest, paid);
    bitmap.close();
    return socialJpeg(canvas);
  }

  const [startColor, endColor] =
    manifest.accent === "custom"
      ? [manifest.customColor, darkenHex(manifest.customColor, 0.48)]
      : SOCIAL_THEME_COLORS[manifest.accent];
  const gradient = context.createLinearGradient(0, 0, 1200, 630);
  gradient.addColorStop(0, startColor);
  gradient.addColorStop(1, endColor);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1200, 630);

  roundedRect(context, 70, 55, 1060, 520, 40);
  context.fillStyle = "white";
  context.fill();

  roundedRect(context, 100, 85, 470, 460, 28);
  context.save();
  context.clip();
  drawCover(
    context,
    bitmap,
    100,
    85,
    470,
    460,
    manifest.photoPositionX,
    manifest.photoPositionY,
  );
  context.restore();

  context.fillStyle = "oklch(0.43 0.06 345)";
  context.font = "700 24px system-ui";
  context.fillText(manifest.occasion, 625, 140, 430);
  context.fillStyle = "oklch(0.18 0.025 345)";
  context.font = "700 58px system-ui";
  const titleY = drawWrapped(context, manifest.title, 625, 220, 430, 64, 2);
  context.fillStyle = "oklch(0.29 0.035 345)";
  context.font = "32px system-ui";
  drawWrapped(context, manifest.message, 625, titleY + 58, 430, 42, 4);
  context.fillStyle = "oklch(0.38 0.07 345)";
  context.font = "700 25px system-ui";
  context.fillText(manifest.signature || (paid ? "" : "holocard ✦"), 625, 510, 430);

  bitmap.close();
  return socialJpeg(canvas);
}

async function socialJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("Could not render social image");
  return blob;
}

async function uploadSocialPreview(card: CreatedCard, photo: Blob): Promise<void> {
  const social = await createSocialPreview(photo, card);
  const response = await fetch(`/api/cards/${card.id}/social`, {
    method: "PUT",
    headers: { "x-edit-token": card.editToken, "content-type": "image/jpeg" },
    body: social,
  });
  if (!response.ok) throw new Error("Could not upload social preview");
}

function roundedRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function drawCover(
  context: CanvasRenderingContext2D,
  image: ImageBitmap,
  x: number,
  y: number,
  width: number,
  height: number,
  positionX = 50,
  positionY = 50,
) {
  const scale = Math.max(width / image.width, height / image.height);
  const drawnWidth = image.width * scale;
  const drawnHeight = image.height * scale;
  context.drawImage(
    image,
    x + (width - drawnWidth) * (positionX / 100),
    y + (height - drawnHeight) * (positionY / 100),
    drawnWidth,
    drawnHeight,
  );
}

function drawWrapped(
  context: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (context.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, maxLines);
  if (lines.length > maxLines) visible[maxLines - 1] = `${visible[maxLines - 1].replace(/[.,;:!?]?$/, "")}…`;
  visible.forEach((value, index) => {
    context.fillText(value, x, y + index * lineHeight, maxWidth);
  });
  return y + Math.max(0, visible.length - 1) * lineHeight;
}

function darkenHex(hex: string, amount: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (shift: number) => Math.round(((value >> shift) & 0xff) * (1 - amount));
  return `rgb(${channel(16)} ${channel(8)} ${channel(0)})`;
}
