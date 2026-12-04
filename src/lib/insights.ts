import type { Venue } from "./types";

/**
 * Home-page market insights, derived live from the exact venue set the stock
 * grid is built from (no extra upstream calls, no invented numbers):
 *
 * - biggestDislocation: the non-thin venue whose premium vs the CoinGecko
 *   aggregate is farthest from parity right now. Thin venues are excluded —
 *   a wild quote on $200 of reserve is noise, not a dislocation you can trade.
 * - deepestVenue: the single Solana pool with the largest reserve across
 *   every tracked stock.
 */
export interface InsightVenue {
  symbol: string;
  stockName: string;
  dexName: string;
  poolName: string;
  issuerSymbol: string;
  counterSymbol: string | null;
  premiumVsAggregate: number | null;
  reserveUsd: number;
  scoreTotal: number;
}

export interface MarketInsights {
  biggestDislocation: InsightVenue | null;
  deepestVenue: InsightVenue | null;
}

function toInsight(symbol: string, stockName: string, v: Venue): InsightVenue {
  return {
    symbol,
    stockName,
    dexName: v.dexName,
    poolName: v.poolName,
    issuerSymbol: v.issuerSymbol,
    counterSymbol: v.counterSymbol,
    premiumVsAggregate: v.premiumVsAggregate,
    reserveUsd: v.reserveUsd,
    scoreTotal: v.score.total,
  };
}

export function computeInsights(
  entries: Array<{ symbol: string; name: string; venues: Venue[] }>,
): MarketInsights {
  let dislocation: InsightVenue | null = null;
  let deepest: InsightVenue | null = null;

  for (const entry of entries) {
    for (const v of entry.venues) {
      if (deepest == null || v.reserveUsd > deepest.reserveUsd) {
        deepest = toInsight(entry.symbol, entry.name, v);
      }
      if (v.thin || v.premiumVsAggregate == null || !Number.isFinite(v.premiumVsAggregate)) continue;
      const abs = Math.abs(v.premiumVsAggregate);
      if (
        dislocation == null ||
        abs > Math.abs(dislocation.premiumVsAggregate as number) ||
        (abs === Math.abs(dislocation.premiumVsAggregate as number) && v.reserveUsd > dislocation.reserveUsd)
      ) {
        dislocation = toInsight(entry.symbol, entry.name, v);
      }
    }
  }

  return { biggestDislocation: dislocation, deepestVenue: deepest };
}
