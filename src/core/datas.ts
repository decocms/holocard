// The dates Brazil sends cards on. The site leads with the one coming up, in São Paulo time,
// and leaves the one that just passed for last: a year away, it waits at the end of the list.
import { CARD_THEMES, type CardTheme } from "./themes";

const DAY = 86_400_000;

/** Easter Sunday, by the anonymous Gregorian algorithm (Meeus/Jones/Butcher). */
export function easter(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

const on = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day));
/** The second Sunday of a month: Dia das Mães in May, Dia dos Pais in August. */
const secondSunday = (year: number, month: number) => {
  const first = on(year, month, 1);
  return on(year, month, 1 + ((7 - first.getUTCDay()) % 7) + 7);
};

interface Occasion {
  theme: CardTheme;
  date: (year: number) => Date;
  /** Days before the date when the theme starts to lead, and days after when it stops. */
  before: number;
  after: number;
}

/** Themes still rendered for cards already made, but no longer offered. */
export const RETIRED: CardTheme[] = ["junina"];

export const OCCASIONS: Occasion[] = [
  { theme: "ano-novo", date: (year) => on(year, 1, 1), before: 30, after: 6 },
  // Tuesday, 47 days before Easter. The blocos start weeks earlier.
  { theme: "carnaval", date: (year) => new Date(easter(year).getTime() - 47 * DAY), before: 40, after: 0 },
  { theme: "pascoa", date: easter, before: 30, after: 0 },
  { theme: "maes", date: (year) => secondSunday(year, 5), before: 30, after: 0 },
  { theme: "namorados", date: (year) => on(year, 6, 12), before: 30, after: 0 },
  { theme: "pais", date: (year) => secondSunday(year, 8), before: 30, after: 0 },
  { theme: "criancas", date: (year) => on(year, 10, 12), before: 30, after: 0 },
  { theme: "natal", date: (year) => on(year, 12, 25), before: 45, after: 1 },
];

/** Today in São Paulo, as a UTC midnight, whatever the clock of the device says about its zone. */
export function todayInBrazil(now = new Date()): Date {
  // Parts, not a formatted string: the en-CA date format has changed between browser versions.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value);
  return on(part("year"), part("month"), part("day"));
}

/** Days from today to the next date of this occasion whose window has not closed (negative inside "after"). */
function daysTo({ date, after }: Occasion, today: Date): number {
  const year = today.getUTCFullYear();
  const when = [date(year), date(year + 1)].find((day) => day.getTime() + after * DAY >= today.getTime())!;
  return Math.round((when.getTime() - today.getTime()) / DAY);
}

/**
 * The themes in the order the site shows them on this day: the dates whose window is open,
 * soonest first (or, when none is, the next one), then the themes for any day, then the
 * other dates by how far away they are, so the one that just passed is last.
 */
export function themeOrder(today = todayInBrazil()): CardTheme[] {
  const dates = OCCASIONS.map((occasion) => {
    const days = daysTo(occasion, today);
    return { theme: occasion.theme, days, open: days <= occasion.before };
  }).sort((one, other) => one.days - other.days);
  const lead = dates.some(({ open }) => open) ? dates.filter(({ open }) => open) : dates.slice(0, 1);
  const rest = dates.filter((date) => !lead.includes(date));
  const anyDay = (Object.keys(CARD_THEMES) as CardTheme[]).filter(
    (theme) => !RETIRED.includes(theme) && !OCCASIONS.some((o) => o.theme === theme),
  );
  return [...lead.map(({ theme }) => theme), ...anyDay, ...rest.map(({ theme }) => theme)];
}
