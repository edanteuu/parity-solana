import { describe, expect, it } from "vitest";
import { computeInsights } from "./insights";
import type { Venue } from "./types";

function venue(partial: Partial<Venue>): Venue {
  return {
    poolAddress: "pool",
    poolName: "NVDAx / USDC",
    dexId: "raydium-clmm",
    dexName: "Raydium CLMM",
    issuerSymbol: "NVDAx",
    issuerName: "xStocks (Backed)",
    mint: "mint",
    counterSymbol: "USDC",
    priceUsd: 150,
    premiumVsAggregate: 0.001,
    reserveUsd: 100_000,
    volume24hUsd: 50_000,
    volume1hUsd: 1_000,
    tx24h: 100,
    buyers24h: 10,
    sellers24h: 10,
    priceChange24hPct: 0,
    poolCreatedAt: null,
    score: { total: 80, depth: 30, turnover: 20, fairness: 22, activity: 8 },
    thin: false,
    ...partial,
  };
}

describe("computeInsights", () => {
  it("picks the largest absolute premium among non-thin venues", () => {
    const insights = computeInsights([
      {
        symbol: "NVDA",
        name: "Nvidia",
        venues: [
          venue({ poolAddress: "a", premiumVsAggregate: 0.012, reserveUsd: 500_000 }),
          venue({ poolAddress: "b", premiumVsAggregate: -0.02, reserveUsd: 200_000 }),
          venue({ poolAddress: "c", premiumVsAggregate: 0.05, reserveUsd: 500, thin: true }), // dust noise, excluded
        ],
      },
      {
        symbol: "TSLA",
        name: "Tesla",
        venues: [venue({ poolAddress: "d", premiumVsAggregate: 0.015, reserveUsd: 300_000 })],
      },
    ]);
    expect(insights.biggestDislocation?.symbol).toBe("NVDA");
    expect(insights.biggestDislocation?.premiumVsAggregate).toBe(-0.02);
  });

  it("picks the deepest venue overall by reserve", () => {
    const insights = computeInsights([
      { symbol: "NVDA", name: "Nvidia", venues: [venue({ poolAddress: "a", reserveUsd: 900_000 })] },
      {
        symbol: "SPY",
        name: "SPDR S&P 500 ETF Trust",
        venues: [venue({ poolAddress: "b", reserveUsd: 2_400_000, dexName: "Orca" })],
      },
    ]);
    expect(insights.deepestVenue?.symbol).toBe("SPY");
    expect(insights.deepestVenue?.dexName).toBe("Orca");
    expect(insights.deepestVenue?.reserveUsd).toBe(2_400_000);
  });

  it("breaks premium ties toward deeper reserve and skips unknown premiums", () => {
    const insights = computeInsights([
      {
        symbol: "AAPL",
        name: "Apple",
        venues: [
          venue({ poolAddress: "a", premiumVsAggregate: null, reserveUsd: 5_000_000 }),
          venue({ poolAddress: "b", premiumVsAggregate: 0.01, reserveUsd: 100_000 }),
          venue({ poolAddress: "c", premiumVsAggregate: -0.01, reserveUsd: 400_000 }),
        ],
      },
    ]);
    expect(insights.biggestDislocation?.reserveUsd).toBe(400_000);
    expect(insights.deepestVenue?.reserveUsd).toBe(5_000_000);
  });

  it("returns nulls when there are no venues", () => {
    expect(computeInsights([])).toEqual({ biggestDislocation: null, deepestVenue: null });
    expect(computeInsights([{ symbol: "NVDA", name: "Nvidia", venues: [] }])).toEqual({
      biggestDislocation: null,
      deepestVenue: null,
    });
  });
});
