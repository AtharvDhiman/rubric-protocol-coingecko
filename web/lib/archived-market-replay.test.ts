import { expect, it } from "vitest";
import { evaluateMarketClauses, type MarketObservation } from "./market-policy";
import { replayArchivedMarketChecks } from "./archived-market-replay";
import { hashVerdictHex } from "./hash";

const address = "So11111111111111111111111111111111111111112";
const clause = `COINGECKO_TOKEN:${address} POLICY_V1 volume24hUsd >= 1000 USD`;
const when = new Date("2026-12-10T12:00:00Z");
const source: MarketObservation = { address, poolAddress: address, endpoint: "source", sourceUrl: "pool", fetchedAt: when.toISOString(),
  lastTradeAt: when.toISOString(), decimals: { volume24hUsd: "999.99", marketCapUsd: null, priceUsd: "1", fdvUsd: null, liquidityUsd: null } };

it("replays the original numerical comparison and historical freshness without fetching new quotes", () => {
  const marketChecks = evaluateMarketClauses([clause], [source], when.getTime());
  expect(replayArchivedMarketChecks({ marketChecks })).toMatchObject([
    { status: "matched", result: "REJECTED", evaluatedAt: when.toISOString(), mode: "comparison_and_freshness" },
  ]);
  const altered = { ...marketChecks[0], observed: "2000" };
  expect(replayArchivedMarketChecks({ marketChecks: [altered] })).toMatchObject([{ status: "mismatch", evidenceHashMatches: false }]);
});

it("checks historical comparisons while preserving the hash format of older receipts", () => {
  const check = evaluateMarketClauses([clause], [source], when.getTime())[0] as Record<string, unknown>;
  delete check.evaluatedAt;
  delete check.evidenceHash;
  expect(replayArchivedMarketChecks({ marketChecks: [{ ...check, evidenceHash: hashVerdictHex(check) }] })).toMatchObject([
    { status: "matched", mode: "comparison_only", evaluatedAt: null },
  ]);
});

it("recognizes the original stale-data hold and rejects malformed records", () => {
  const marketChecks = evaluateMarketClauses([clause], [source], when.getTime() + 300_000);
  expect(replayArchivedMarketChecks({ marketChecks })).toMatchObject([{ status: "matched", result: "HOLD" }]);
  expect(replayArchivedMarketChecks({ marketChecks: [{ result: "APPROVED" }] })).toEqual([{ status: "invalid" }]);
});
