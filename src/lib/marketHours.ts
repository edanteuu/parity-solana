/**
 * US equity market hours: 09:30–16:00 America/New_York, Monday–Friday.
 * Exchange holidays are not modelled (stated in the UI).
 * Uses Intl so EST/EDT transitions are handled by the platform tz database.
 */

import type { OvernightDrift } from "./types";

const etFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface EtParts {
  weekday: string; // Mon..Sun
  hour: number;
  minute: number;
}

export function etParts(date: Date): EtParts {
  const parts = etFormatter.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return {
    weekday: get("weekday"),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
  };
}

export function isUsMarketOpen(date: Date): boolean {
  const { weekday, hour, minute } = etParts(date);
  if (weekday === "Sat" || weekday === "Sun") return false;
  const mins = hour * 60 + minute;
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

export function marketStatusLabel(date: Date): string {
  return isUsMarketOpen(date) ? "US market open" : "US market closed — tokenized stocks still trade";
}

/** Human label for the next open/close boundary, in ET terms. */
export function nextMarketEventLabel(date: Date): string {
  const { weekday, hour, minute } = etParts(date);
  const mins = hour * 60 + minute;
  if (isUsMarketOpen(date)) return "Closes 16:00 ET today";
  if (weekday !== "Sat" && weekday !== "Sun" && mins < 9 * 60 + 30) return "Opens 09:30 ET today";
  // after close or weekend: find next weekday name
  const order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  let idx = order.indexOf(weekday);
  for (let i = 1; i <= 7; i++) {
    const next = order[(idx + i) % 7];
    if (next !== "Sat" && next !== "Sun") {
      return i === 1 ? "Opens 09:30 ET tomorrow" : `Opens 09:30 ET ${next}`;
    }
  }
  return "Opens 09:30 ET next weekday";
}

/**
 * Overnight drift: split the premium series at the US market bell.
 *
 * - marketOpenAvgPremium: mean premium of points stamped while the US market
 *   was open (09:30–16:00 ET, Mon–Fri).
 * - overnightAvgPremium: mean premium while the market was closed
 *   (overnights and weekends — tokenized stocks keep trading).
 * - overnightPeakPremium: the signed premium of the largest overnight
 *   dislocation (max |premium| among closed points), with its timestamp.
 *
 * Honesty rules: points without a premium are ignored; a bucket needs at
 * least 2 points to earn an average; with fewer than 6 usable points overall
 * every stat stays null so the UI shows an empty state instead of noise.
 */
export function computeOvernightDrift(
  points: Array<{ ts: number; premium: number | null; marketOpen: boolean }>,
): OvernightDrift {
  const usable = points.filter((p) => p.premium != null && Number.isFinite(p.premium));
  const open = usable.filter((p) => p.marketOpen);
  const closed = usable.filter((p) => !p.marketOpen);
  const windowHours =
    usable.length >= 2 ? Math.round(((usable[usable.length - 1].ts - usable[0].ts) / 3600) * 10) / 10 : 0;

  const empty: OvernightDrift = {
    marketOpenAvgPremium: null,
    overnightAvgPremium: null,
    overnightPeakPremium: null,
    overnightPeakTs: null,
    marketOpenPoints: open.length,
    overnightPoints: closed.length,
    windowHours,
  };
  if (usable.length < 6) return empty;

  const avg = (xs: typeof usable): number | null =>
    xs.length >= 2 ? xs.reduce((s, p) => s + (p.premium as number), 0) / xs.length : null;

  let peak: (typeof usable)[number] | null = null;
  for (const p of closed) {
    if (peak == null || Math.abs(p.premium as number) > Math.abs(peak.premium as number)) peak = p;
  }

  return {
    marketOpenAvgPremium: avg(open),
    overnightAvgPremium: avg(closed),
    overnightPeakPremium: peak ? (peak.premium as number) : null,
    overnightPeakTs: peak ? peak.ts : null,
    marketOpenPoints: open.length,
    overnightPoints: closed.length,
    windowHours,
  };
}

/** Group consecutive open points into [startTs, endTs] shading intervals. */
export function openIntervals(points: Array<{ ts: number; marketOpen: boolean }>): Array<[number, number]> {
  const intervals: Array<[number, number]> = [];
  let start: number | null = null;
  let prev = 0;
  for (const p of points) {
    if (p.marketOpen && start == null) start = p.ts;
    if (!p.marketOpen && start != null) {
      intervals.push([start, prev]);
      start = null;
    }
    prev = p.ts;
  }
  if (start != null) intervals.push([start, prev]);
  return intervals;
}
