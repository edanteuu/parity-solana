import type { ScoreBreakdown } from "./types";

export function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.min(1, Math.max(0, x));
}

/** Premium as a fraction: (venuePrice - aggregate) / aggregate. Null-safe. */
export function premium(venuePrice: number | null, aggregatePrice: number | null): number | null {
  if (venuePrice == null || aggregatePrice == null) return null;
  if (!Number.isFinite(venuePrice) || !Number.isFinite(aggregatePrice) || aggregatePrice <= 0) return null;
  return (venuePrice - aggregatePrice) / aggregatePrice;
}

export interface ScoreInputs {
  reserveUsd: number;
  volume24hUsd: number;
  tx24h: number;
  premiumVsAggregate: number | null;
}

/**
 * Parity Execution Score (0–100). Transparent, shown in the UI:
 * - Depth     40 pts: log-scaled reserve; full marks at ~$2.5M (10^6.4)
 * - Turnover  25 pts: 24h volume / reserve, capped at a ratio of 2
 * - Fairness  25 pts: 1 − |premium| / 3%; a 3% premium scores 0.
 *             Unknown premium scores half (12.5) rather than pretending.
 * - Activity  10 pts: log-scaled 24h transactions; full marks at ~31,600 tx
 */
export function executionScore(input: ScoreInputs): ScoreBreakdown {
  const reserve = Math.max(0, input.reserveUsd || 0);
  const volume = Math.max(0, input.volume24hUsd || 0);
  const tx = Math.max(0, input.tx24h || 0);

  const depth = 40 * clamp01(Math.log10(reserve + 1) / 6.4);

  const ratio = reserve > 0 ? volume / reserve : 0;
  const turnover = 25 * clamp01(ratio / 2);

  const fairness =
    input.premiumVsAggregate == null || !Number.isFinite(input.premiumVsAggregate)
      ? 12.5
      : 25 * clamp01(1 - Math.abs(input.premiumVsAggregate) / 0.03);

  const activity = 10 * clamp01(Math.log10(tx + 1) / 4.5);

  const total = Math.round((depth + turnover + fairness + activity) * 10) / 10;
  return {
    total,
    depth: Math.round(depth * 10) / 10,
    turnover: Math.round(turnover * 10) / 10,
    fairness: Math.round(fairness * 10) / 10,
    activity: Math.round(activity * 10) / 10,
  };
}

/** A venue under this reserve is flagged thin — a good score on tiny depth is not executable size. */
export const THIN_RESERVE_USD = 10_000;

export function pickBestVenue<T extends { reserveUsd: number; score: ScoreBreakdown }>(venues: T[]): T | null {
  if (venues.length === 0) return null;
  const deep = venues.filter((v) => v.reserveUsd >= THIN_RESERVE_USD);
  const pool = deep.length > 0 ? deep : venues;
  return [...pool].sort((a, b) => b.score.total - a.score.total)[0] ?? null;
}
