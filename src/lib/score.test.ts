import { describe, expect, it } from "vitest";
import { executionScore, premium, pickBestVenue } from "./score";

describe("premium", () => {
  it("computes signed premium fractions", () => {
    expect(premium(102, 100)).toBeCloseTo(0.02);
    expect(premium(99, 100)).toBeCloseTo(-0.01);
    expect(premium(100, 100)).toBe(0);
  });
  it("is null-safe", () => {
    expect(premium(null, 100)).toBeNull();
    expect(premium(100, null)).toBeNull();
    expect(premium(100, 0)).toBeNull();
    expect(premium(Number.NaN, 100)).toBeNull();
  });
});

describe("executionScore", () => {
  it("scores a deep, active, fair venue near the top", () => {
    const s = executionScore({ reserveUsd: 2_462_152, volume24hUsd: 4_161_817, tx24h: 23_598, premiumVsAggregate: 0.001 });
    expect(s.total).toBeGreaterThan(85);
    expect(s.depth).toBeGreaterThan(38);
    expect(s.fairness).toBeGreaterThan(23);
  });

  it("punishes thin, expensive venues", () => {
    const s = executionScore({ reserveUsd: 5_000, volume24hUsd: 1_000, tx24h: 12, premiumVsAggregate: 0.025 });
    expect(s.total).toBeLessThan(35);
    expect(s.fairness).toBeLessThan(5);
  });

  it("gives half fairness points when premium is unknown instead of faking precision", () => {
    const s = executionScore({ reserveUsd: 100_000, volume24hUsd: 100_000, tx24h: 500, premiumVsAggregate: null });
    expect(s.fairness).toBe(12.5);
  });

  it("caps turnover at a volume/reserve ratio of 2", () => {
    const a = executionScore({ reserveUsd: 100_000, volume24hUsd: 200_000, tx24h: 0, premiumVsAggregate: 0 });
    const b = executionScore({ reserveUsd: 100_000, volume24hUsd: 2_000_000, tx24h: 0, premiumVsAggregate: 0 });
    expect(a.turnover).toBe(25);
    expect(b.turnover).toBe(25);
  });

  it("stays within 0..100 and handles zeros", () => {
    const s = executionScore({ reserveUsd: 0, volume24hUsd: 0, tx24h: 0, premiumVsAggregate: 0.5 });
    expect(s.total).toBeGreaterThanOrEqual(0);
    expect(s.total).toBeLessThanOrEqual(100);
    expect(s.depth).toBe(0);
  });

  it("breakdown sums to the total (within rounding)", () => {
    const s = executionScore({ reserveUsd: 262_172, volume24hUsd: 2_437_726, tx24h: 30_987, premiumVsAggregate: -0.0004 });
    expect(Math.abs(s.depth + s.turnover + s.fairness + s.activity - s.total)).toBeLessThanOrEqual(0.3);
  });
});

describe("pickBestVenue", () => {
  it("prefers the best deep venue over a higher-scoring thin one", () => {
    const thin = { reserveUsd: 2_000, score: executionScore({ reserveUsd: 2_000, volume24hUsd: 50_000, tx24h: 9_000, premiumVsAggregate: 0 }) };
    const deep = { reserveUsd: 900_000, score: executionScore({ reserveUsd: 900_000, volume24hUsd: 300_000, tx24h: 4_000, premiumVsAggregate: 0.004 }) };
    // Even if the thin venue scored higher on turnover, executable depth wins.
    const picked = pickBestVenue([thin, deep]);
    expect(picked?.reserveUsd).toBe(900_000);
  });
  it("falls back to thin venues when nothing is deep, and null when empty", () => {
    const only = { reserveUsd: 500, score: executionScore({ reserveUsd: 500, volume24hUsd: 100, tx24h: 3, premiumVsAggregate: 0.01 }) };
    expect(pickBestVenue([only])).toBe(only);
    expect(pickBestVenue([])).toBeNull();
  });
});
