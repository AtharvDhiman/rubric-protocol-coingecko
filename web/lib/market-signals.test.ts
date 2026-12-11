import { expect, it } from "vitest";
import { defaultScoutSettings, type PoolObservation } from "./market-scout";
import { comparableObservation, evaluateMonitoringSignals } from "./market-signals";

const pool: PoolObservation = {
  network: "solana", mint: "mint", pool: "pool", name: "Fixture",
  observedAt: "2026-12-11T07:00:00.000Z", createdAt: null,
  liquidity: 40_000, volume: 90_000, price: 1, marketCap: null, fdv: null,
  change24h: -29, transactions24h: 50, topHolderShare: 71,
  mintAuthority: null, freezeAuthority: null, discovery: "watchlist", endpoint: "/token", sourceUrl: "https://example.test/",
};
const prior = { ...pool, observedAt: "2026-12-11T06:00:00.000Z", liquidity: 100_000, volume: 30_000 };

it("evaluates price, liquidity, volume and holder rules using the saved thresholds", () => {
  const evaluate = (focus: "price" | "liquidity" | "volume" | "holders", extra = {}) =>
    evaluateMonitoringSignals(pool, prior, { ...defaultScoutSettings, monitoringFocus: focus, ...extra }, true, 45, 20);
  expect(evaluate("price", { priceMovePct: 25 })).toMatchObject([{ code: "price", value: -29, threshold: 25 }]);
  expect(evaluate("liquidity", { liquidityDropPct: 50 })).toMatchObject([{ code: "reserve-drop", value: 60, threshold: 50, baselineAt: prior.observedAt }]);
  expect(evaluate("volume", { volumeSpikeMultiplier: 2.5 })).toMatchObject([{ code: "volume-spike", value: 3, threshold: 2.5 }]);
  expect(evaluate("holders", { holderAlertPct: 75 })).toEqual([]);
});

it("rejects reused, missing, malformed and stale observations as change baselines", () => {
  expect(comparableObservation(pool, pool)).toBeNull();
  expect(comparableObservation(pool, { ...prior, mint: "other" })).toBeNull();
  expect(comparableObservation(pool, { ...prior, observedAt: "invalid" })).toBeNull();
  expect(comparableObservation(pool, { ...prior, observedAt: "2026-11-01T00:00:00Z" })).toBeNull();
  expect(evaluateMonitoringSignals({ ...pool, volume: Infinity }, prior,
    { ...defaultScoutSettings, monitoringFocus: "volume" }, true, null, null)).toEqual([]);
});

it("requires comparable, complete multi-pool inputs for concentration changes", () => {
  const coverage = { counted: 2, listed: 2, poolIds: ["a", "b"], leadingSharePct: 58 };
  const current = { ...pool, poolCoverage: coverage };
  const settings = { ...defaultScoutSettings, monitoringFocus: "pool_concentration" as const };
  expect(evaluateMonitoringSignals(current, { ...prior, poolCoverage: { ...coverage, leadingSharePct: 78 } },
    settings, true, null, null)).toMatchObject([{ code: "pool-share", value: 20 }]);
  expect(evaluateMonitoringSignals(current, { ...prior, poolCoverage: { ...coverage, listed: 3, leadingSharePct: 78 } },
    settings, true, null, null)).toEqual([]);
});
