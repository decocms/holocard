import { beforeEach, expect, test } from "bun:test";
import { type CreatedCard, isPaying, keepPixVisit, pixVisit, savedCards, storeCards } from "../src/client/saved";
import { MANIFEST } from "./harness";

let blocked: boolean;
const storage = () => {
  const items = new Map<string, string>();
  const guard = () => {
    if (blocked) throw new DOMException("blocked", "QuotaExceededError");
  };
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => (guard(), void items.set(key, value)),
    removeItem: (key: string) => void items.delete(key),
  };
};
const card = (id: string, extra = {}) =>
  ({ id, slug: id, url: `https://holocard.test/${id}`, manifest: MANIFEST, editToken: `key-${id}`, ...extra }) as unknown as CreatedCard;
const ids = () => savedCards().map(({ id }) => id);

beforeEach(() => {
  blocked = false;
  Object.assign(globalThis, { localStorage: storage(), sessionStorage: storage() });
  storeCards([]);
});

test("keeps every card, newest first, and still reads the old single-card format", () => {
  expect(storeCards([card("b"), card("a")])).toBe(true);
  expect(ids()).toEqual(["b", "a"]);
  localStorage.removeItem("holocard:cards");
  expect(ids()).toEqual(["b"]);
});

test("a refused write is reported, and the cards stay until the page closes", () => {
  storeCards([card("a")]);
  blocked = true;
  expect(storeCards([card("b"), card("a")])).toBe(false);
  expect(ids()).toEqual(["b", "a"]);
});

test("the Pix visit brings back the saved card, not its older copy", () => {
  storeCards([card("a", { noPassword: true })]);
  keepPixVisit({ card: card("a", { noPassword: true }), open: true, deadline: 5 });
  storeCards([card("a")]);
  expect(pixVisit()).toMatchObject({ open: true, deadline: 5, card: { id: "a", editToken: "key-a" } });
  expect(pixVisit()?.card.noPassword).toBeUndefined();
  keepPixVisit(null);
  expect(pixVisit()).toBeNull();
});

test("the Pix visit works alone when the card was not saved, and ignores junk", () => {
  keepPixVisit({ card: card("a"), open: false });
  expect(pixVisit()?.card.id).toBe("a");
  sessionStorage.setItem("holocard:pix", '{"card":{"id":"a"}}');
  expect(pixVisit()).toBeNull();
  sessionStorage.setItem("holocard:pix", "{");
  expect(pixVisit()).toBeNull();
});

test("a Pix is being paid while its window is open or its code is still valid", () => {
  const later = Date.now() + 60_000;
  expect(isPaying({ card: card("a"), open: true })).toBe(true);
  expect(isPaying({ card: card("a"), open: false, deadline: later })).toBe(true);
  expect(isPaying({ card: card("a"), open: false })).toBe(false);
  expect(isPaying({ card: card("a"), open: false, deadline: Date.now() - 1 })).toBe(false);
  expect(isPaying({ card: card("a", { paid: true }), open: false, deadline: later })).toBe(false);
});

test("a caixinha never comes back to the paid Pix", () => {
  const pix = { key: "123e4567-e89b-42d3-a456-426614174000", name: "Cida" };
  keepPixVisit({ card: card("a", { manifest: { ...MANIFEST, pix } }), open: true });
  expect(pixVisit()).toBeNull();
});
