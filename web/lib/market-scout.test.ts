import { expect, it } from "vitest";
import { defaultScoutSettings, matchesScout, rankPool, retryAt, riskAssessment, type PoolObservation } from "./market-scout";

const pool: PoolObservation = {
  network: "solana", mint: "mint", pool: "pool", name: "token", observedAt: "2026-12-10T10:00:00Z",
  createdAt: "2026-12-08T10:00:00Z", liquidity: 50_000, volume: 5_000, price: 1, fdv: 40_000,
  marketCap: null, change24h: 2, transactions24h: 40, topHolderShare: null, mintAuthority: null,
  freezeAuthority: null, discovery: "new", endpoint: "example", sourceUrl: "example",
};
it("does not conflate missing market cap with FDV", () => {
  expect(matchesScout(pool, { ...defaultScoutSettings, maxMarketCap: 100_000 })).toBe(false);
  expect(matchesScout(pool, { ...defaultScoutSettings, maxFdv: 100_000 })).toBe(true);
});
it("labels missing authority and holder inputs and lowers evidence coverage", () => {
  const result = riskAssessment(pool, defaultScoutSettings);
  expect(result.coverage).toBeLessThan(80);
  expect(result.factors.filter(item => item.score === null).map(item => item.factor)).toEqual(["concentration", "authorities", "valuation"]);
  expect(matchesScout(pool, { ...defaultScoutSettings, requireRevokedAuthorities: true })).toBe(false);
});
it("gives more observed depth and activity a higher discovery rank", () => {
  expect(rankPool({ ...pool, liquidity: 100_000, transactions24h: 900 })).toBeGreaterThan(rankPool(pool));
});
it("honors provider backoff and applies bounded jitter", () => {
  expect(retryAt(1, 0, 0).getTime()).toBe(240_000);
  expect(retryAt(1, 0, 1).getTime()).toBe(300_000);
  expect(retryAt(1, 0, 1, 500_000).getTime()).toBe(500_000);
});
