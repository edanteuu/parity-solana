import { describe, expect, it } from "vitest";
import { computeOvernightDrift, isUsMarketOpen, nextMarketEventLabel, openIntervals } from "./marketHours";

describe("isUsMarketOpen", () => {
  it("is open mid-session in winter (EST, UTC-5)", () => {
    // Thu 2026-01-15 15:00 UTC = 10:00 EST
    expect(isUsMarketOpen(new Date("2026-01-15T15:00:00Z"))).toBe(true);
  });
  it("is open mid-session in summer (EDT, UTC-4)", () => {
    // Wed 2026-07-15 15:00 UTC = 11:00 EDT
    expect(isUsMarketOpen(new Date("2026-07-15T15:00:00Z"))).toBe(true);
  });
  it("is closed before the 09:30 ET open", () => {
    // Wed 2026-12-02 14:00 UTC = 09:00 EST
    expect(isUsMarketOpen(new Date("2026-12-02T14:00:00Z"))).toBe(false);
    // 09:30 EST exactly = open
    expect(isUsMarketOpen(new Date("2026-12-02T14:30:00Z"))).toBe(true);
  });
  it("is closed at and after 16:00 ET", () => {
    expect(isUsMarketOpen(new Date("2026-12-02T21:00:00Z"))).toBe(false); // 16:00 EST
    expect(isUsMarketOpen(new Date("2026-12-02T20:59:00Z"))).toBe(true); // 15:59 EST
  });
  it("is closed overnight and on weekends", () => {
    expect(isUsMarketOpen(new Date("2026-12-02T02:00:00Z"))).toBe(false); // Tue 21:00 EST
    expect(isUsMarketOpen(new Date("2026-12-05T17:00:00Z"))).toBe(false); // Saturday
    expect(isUsMarketOpen(new Date("2026-12-06T17:00:00Z"))).toBe(false); // Sunday
  });
});

describe("nextMarketEventLabel", () => {
  it("reports close while open and next open while closed", () => {
    expect(nextMarketEventLabel(new Date("2026-12-02T15:00:00Z"))).toContain("Closes 16:00 ET");
    expect(nextMarketEventLabel(new Date("2026-12-02T13:00:00Z"))).toContain("Opens 09:30 ET today");
    expect(nextMarketEventLabel(new Date("2026-12-04T22:00:00Z"))).toContain("Opens 09:30 ET Mon"); // Fri after close
  });
});

describe("openIntervals", () => {
  it("groups consecutive open points", () => {
    const pts = [
      { ts: 1, marketOpen: false },
      { ts: 2, marketOpen: true },
      { ts: 3, marketOpen: true },
      { ts: 4, marketOpen: false },
      { ts: 5, marketOpen: true },
    ];
    expect(openIntervals(pts)).toEqual([
      [2, 3],
      [5, 5],
    ]);
  });
});

describe("computeOvernightDrift", () => {
  const pt = (ts: number, premium: number | null, marketOpen: boolean) => ({ ts, premium, marketOpen });

  it("averages market-open and overnight premiums separately", () => {
    const drift = computeOvernightDrift([
      pt(0, 0.001, true),
      pt(3600, 0.002, true),
      pt(7200, 0.003, true),
      pt(10800, 0.01, false),
      pt(14400, 0.014, false),
      pt(18000, 0.006, false),
    ]);
    expect(drift.marketOpenAvgPremium).toBeCloseTo(0.002, 10);
    expect(drift.overnightAvgPremium).toBeCloseTo(0.01, 10);
    expect(drift.marketOpenPoints).toBe(3);
    expect(drift.overnightPoints).toBe(3);
    expect(drift.windowHours).toBe(5);
  });

  it("reports the largest overnight dislocation as a signed peak", () => {
    const drift = computeOvernightDrift([
      pt(0, 0.001, true),
      pt(3600, 0.001, true),
      pt(7200, 0.001, true),
      pt(10800, 0.008, false),
      pt(14400, -0.02, false), // bigger dislocation, negative side
      pt(18000, 0.004, false),
    ]);
    expect(drift.overnightPeakPremium).toBe(-0.02);
    expect(drift.overnightPeakTs).toBe(14400);
  });

  it("ignores points without a premium", () => {
    const drift = computeOvernightDrift([
      pt(0, 0.002, true),
      pt(3600, null, true),
      pt(7200, 0.004, true),
      pt(10800, null, false),
      pt(14400, 0.01, false),
      pt(18000, 0.012, false),
      pt(21600, 0.008, false),
      pt(25200, 0.01, false),
    ]);
    expect(drift.marketOpenAvgPremium).toBeCloseTo(0.003, 10);
    expect(drift.overnightAvgPremium).toBeCloseTo(0.01, 10);
    expect(drift.marketOpenPoints).toBe(2);
    expect(drift.overnightPoints).toBe(4);
  });

  it("keeps every stat null when the window is too thin", () => {
    const drift = computeOvernightDrift([pt(0, 0.01, true), pt(3600, 0.02, false), pt(7200, 0.03, false)]);
    expect(drift.marketOpenAvgPremium).toBeNull();
    expect(drift.overnightAvgPremium).toBeNull();
    expect(drift.overnightPeakPremium).toBeNull();
    expect(drift.overnightPeakTs).toBeNull();
    expect(drift.overnightPoints).toBe(2);
  });

  it("withholds an average for a bucket with a single point but still peaks", () => {
    const drift = computeOvernightDrift([
      pt(0, 0.005, true), // only one market-open point
      pt(3600, 0.01, false),
      pt(7200, 0.011, false),
      pt(10800, 0.009, false),
      pt(14400, 0.012, false),
      pt(18000, 0.01, false),
    ]);
    expect(drift.marketOpenAvgPremium).toBeNull();
    expect(drift.overnightAvgPremium).toBeCloseTo(0.0104, 10);
    expect(drift.overnightPeakPremium).toBe(0.012);
  });

  it("returns nulls for an empty series", () => {
    const drift = computeOvernightDrift([]);
    expect(drift.marketOpenAvgPremium).toBeNull();
    expect(drift.overnightAvgPremium).toBeNull();
    expect(drift.overnightPeakPremium).toBeNull();
    expect(drift.windowHours).toBe(0);
  });
});
