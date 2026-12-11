import { expect, it } from "vitest";
import { marketRiskIndicators, safeRatio } from "./market-risk";

const now = Date.parse("2026-12-11T08:00:00Z");
const observation = { source: "https://example.test/token", observedAt: new Date(now - 60_000).toISOString(),
  liquidity: 10_000, volume: 125_000, prices: [1, 1.2], leadingShare: 83, measuredPools: 2, listedPools: 3,
  days: [7, 6, 5, 4, 3, 2, 1].map(i => ({ timestamp: (now - i * 86_400_000) / 1000, closeUsd: 1, volumeUsd: i === 1 ? 500 : 100 })) };

it("reports reproducible depth, price divergence, concentration and daily volume observations", () => {
  const [turnover, spread, concentration, volume] = marketRiskIndicators(observation, now);
  expect(turnover).toMatchObject({ value: 12.5, severity: "elevated" });
  expect(spread.value).toBeCloseTo(20);
  expect(concentration).toMatchObject({ value: 83, coverage: "2 of 3 returned pools had a reserve" });
  expect(volume).toMatchObject({ value: 5, severity: "elevated" });
});

it("does not turn malformed, stale, missing or extreme values into risk evidence", () => {
  expect(safeRatio(Number.MAX_VALUE, Number.MIN_VALUE)).toBeNull();
  expect(safeRatio(12, 0)).toBeNull();
  expect(safeRatio(null, 8)).toBeNull();
  const data = { ...observation, observedAt: "2026-12-10T01:00:00Z", prices: [0, NaN, Infinity], days: [] };
  expect(marketRiskIndicators(data, now).map(risk => risk.severity)).toEqual(Array(4).fill("unavailable"));
});
