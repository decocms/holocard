import { expect, test } from "bun:test";
import { ANIMAIS, themeAnimal } from "../src/core/animais";
import { easter, OCCASIONS, RETIRED, themeOrder, todayInBrazil } from "../src/core/datas";
import { CARD_THEMES, type CardTheme } from "../src/core/themes";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const dateOf = (theme: CardTheme, year: number) =>
  OCCASIONS.find((occasion) => occasion.theme === theme)!.date(year).toISOString().slice(0, 10);

test("the movable and fixed dates of 2027 and 2028", () => {
  expect(easter(2026).toISOString().slice(0, 10)).toBe("2026-04-05");
  const expected: Record<number, Partial<Record<CardTheme, string>>> = {
    2027: {
      "ano-novo": "2027-01-01",
      carnaval: "2027-02-09",
      pascoa: "2027-03-28",
      maes: "2027-05-09",
      namorados: "2027-06-12",
      pais: "2027-08-08",
      criancas: "2027-10-12",
      natal: "2027-12-25",
    },
    2028: { carnaval: "2028-02-29", pascoa: "2028-04-16", maes: "2028-05-14", pais: "2028-08-13" },
  };
  for (const [year, dates] of Object.entries(expected)) {
    for (const [theme, date] of Object.entries(dates)) expect([theme, dateOf(theme as CardTheme, Number(year))]).toEqual([theme, date]);
  }
});

test("the date coming up leads, the one that just passed is last, the others in between", () => {
  const anyDay: CardTheme[] = ["aniversario", "amor", "obrigado", "amizade"];
  const order = (iso: string) => themeOrder(day(iso));
  expect(order("2026-12-27")).toEqual([
    "ano-novo",
    ...anyDay,
    "carnaval",
    "pascoa",
    "maes",
    "namorados",
    "pais",
    "criancas",
    "natal",
  ]);
  expect(order("2027-01-15")[0]).toBe("carnaval");
  expect(order("2027-01-15").at(-1)).toBe("ano-novo");
  expect(order("2026-12-01")[0]).toBe("natal");
  expect(order("2026-12-10").slice(0, 2)).toEqual(["natal", "ano-novo"]); // both windows open
  expect(order("2027-04-20")[0]).toBe("maes");
  expect(order("2027-04-20").at(-1)).toBe("pascoa");
  expect(order("2027-10-20")[0]).toBe("natal"); // no window open: the next date still leads
  for (const iso of ["2027-02-10", "2027-06-25", "2027-09-01"]) {
    expect(order(iso).toSorted()).toEqual((Object.keys(CARD_THEMES) as CardTheme[]).filter((t) => !RETIRED.includes(t)).toSorted());
  }
});

test("São Paulo's date, not the device's zone", () => {
  // 01:30 UTC on Jan 1 is still Dec 31 in São Paulo (UTC-3).
  expect(todayInBrazil(new Date("2027-01-01T01:30:00Z")).toISOString().slice(0, 10)).toBe("2026-12-31");
});

test("every theme has an animal to show while there is no photo", () => {
  for (const theme of Object.keys(CARD_THEMES) as CardTheme[]) expect(ANIMAIS).toContain(themeAnimal(theme));
});
