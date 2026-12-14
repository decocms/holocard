// What this browser remembers: the cards made or opened here, with their keys, and
// the card waiting for a Pix in this tab.
import { CardManifestSchema, type PublicCard } from "@/core/types";

export interface CreatedCard extends PublicCard {
  editToken: string;
  /** Made here without a password: this browser has the only key. */
  noPassword?: boolean;
}

/** The last one, in the format older versions of the site read. */
const LAST_KEY = "holocard:last-card";
const CARDS_KEY = "holocard:cards";
const PIX_KEY = "holocard:pix";

/** The key to the AI pictures bought here. The server only knows its hash. */
export interface ImageWallet {
  key: string;
  /** The person already copied the link that opens it elsewhere. */
  linkKept?: boolean;
}

const WALLET_KEY = "holocard:images";

export function savedWallet(): ImageWallet | null {
  const wallet = read("localStorage", WALLET_KEY) as ImageWallet | null;
  return /^[0-9a-f]{64}$/.test(wallet?.key ?? "") ? wallet : null;
}

export const storeWallet = (wallet: ImageWallet) => write("localStorage", WALLET_KEY, wallet);

/** The window of the pictures was on screen when the phone dropped the tab. */
export const imagesWereOpen = () => read("sessionStorage", WALLET_KEY) === true;
export const keepImagesOpen = (open: boolean) => write("sessionStorage", WALLET_KEY, open || null);

// What the browser refused to save, good until the page is closed.
let unsaved: CreatedCard[] = [];

function read(storage: "localStorage" | "sessionStorage", key: string): unknown {
  try {
    return JSON.parse(globalThis[storage].getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** False when the browser did not keep it: storage can be blocked or full. */
function write(storage: "localStorage" | "sessionStorage", key: string, value: unknown): boolean {
  try {
    if (value == null) globalThis[storage].removeItem(key);
    else globalThis[storage].setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function validCard(value: unknown): CreatedCard | null {
  const card = value as CreatedCard | null;
  const manifest = CardManifestSchema.safeParse(card?.manifest);
  return card?.id && card.editToken && manifest.success ? { ...card, manifest: manifest.data } : null;
}

export function savedCards(): CreatedCard[] {
  const list = read("localStorage", CARDS_KEY);
  const found = new Map<string, CreatedCard>();
  for (const value of [...unsaved, read("localStorage", LAST_KEY), ...(Array.isArray(list) ? list : [])]) {
    const card = validCard(value);
    if (card && !found.has(card.id)) found.set(card.id, card);
  }
  return [...found.values()];
}

/** Newest first. False when they will be gone once the page closes. */
export function storeCards(cards: CreatedCard[]): boolean {
  const list = write("localStorage", CARDS_KEY, cards);
  const last = write("localStorage", LAST_KEY, cards[0]);
  unsaved = list && last ? [] : cards;
  return list && last;
}

/** A phone can drop the tab while the person pays in the bank app: this brings the card back. */
export interface PixVisit {
  card: CreatedCard;
  /** The Pix window was on screen. */
  open: boolean;
  /** When the code shown expires, if there was one. */
  deadline?: number;
}

export function keepPixVisit(visit: PixVisit | null): void {
  write("sessionStorage", PIX_KEY, visit);
}

/** The Pix window is on screen, or a code that can still be paid is out there. */
export function isPaying({ card, open, deadline = 0 }: PixVisit): boolean {
  return open || (!card.paid && deadline > Date.now());
}

export function pixVisit(): PixVisit | null {
  const visit = read("sessionStorage", PIX_KEY) as PixVisit | null;
  const card = validCard(visit?.card);
  // A caixinha has nothing to buy.
  if (!visit || !card || card.manifest.pix) return null;
  // The copy kept with the Pix only matters when the browser refused to save the card.
  return { ...visit, card: savedCards().find(({ id }) => id === card.id) ?? card };
}
