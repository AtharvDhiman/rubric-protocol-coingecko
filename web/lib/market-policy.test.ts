import { describe, expect, it } from "vitest";
import { compareMarketDecimals, evaluateMarketClauses, marketReviewAgrees, parseSealedMarketClause, type MarketObservation } from "./market-policy";
import { hashVerdictHex } from "./hash";

const mint = "So11111111111111111111111111111111111111112";
const clause = `COINGECKO_TOKEN:${mint} POLICY_V1 volume24hUsd >= 10000.000000000000000001 USD`;
const now = Date.parse("2026-12-10T10:00:30Z");
const evidence: MarketObservation = {
  address: mint, poolAddress: mint, endpoint: "test-source", sourceUrl: "test-pool",
  fetchedAt: "2026-12-10T10:00:00Z", lastTradeAt: "2026-12-10T09:55:00Z",
  decimals: { priceUsd: "1", volume24hUsd: "10000.000000000000000001", marketCapUsd: null, fdvUsd: null, liquidityUsd: null },
};
describe("sealed market policy", () => {
  it("preserves precision far past IEEE floating point", () => {
    expect(compareMarketDecimals("10000.000000000000000001", "10000.000000000000000002", "<")).toBe(true);
    expect(compareMarketDecimals("1.000", "1", "=")).toBe(true);
    expect(compareMarketDecimals("2", "1", ">")).toBe(true);
    expect(compareMarketDecimals("1", "1", "<=")).toBe(true);
    expect(compareMarketDecimals("1e5", "100", ">=")).toBeNull();
  });
  it("binds policy, source and comparison outcome to a reproducible evidence hash", () => {
    const [{ evidenceHash, ...check }] = evaluateMarketClauses([clause], [evidence], now);
    expect(check).toMatchObject({ result: "APPROVED", retrievedAt: evidence.fetchedAt, freshness: "fresh" });
    expect(evidenceHash).toBe(hashVerdictHex(check));
    expect(parseSealedMarketClause(clause)?.id).not.toBe(parseSealedMarketClause(clause.replace(">=", "<="))?.id);
  });
  it("refuses stale or future observations even when their value meets the policy", () => {
    expect(evaluateMarketClauses([clause], [evidence], now + 200_000)[0].result).toBe("HOLD");
    expect(evaluateMarketClauses([clause], [evidence], now - 40_000)[0].result).toBe("HOLD");
    expect(evaluateMarketClauses([clause], [{ ...evidence, lastTradeAt: "2026-12-08T10:00:00Z" }], now)[0].result).toBe("HOLD");
  });
  it("holds for malformed criteria, missing metric and missing pool", () => {
    const missingMetric = clause.replace("volume24hUsd", "marketCapUsd");
    const ambiguous = clause + " or let the agent decide";
    expect(evaluateMarketClauses([ambiguous, missingMetric], [evidence], now).map(x => x.result)).toEqual(["HOLD", "HOLD"]);
    expect(evaluateMarketClauses([clause], [{ ...evidence, poolAddress: null }], now)[0].result).toBe("HOLD");
    expect(evaluateMarketClauses([clause], [], now)[0].result).toBe("HOLD");
  });
  it("rejects below-floor evidence and contradicting reviews", () => {
    const snapshot = { ...evidence, decimals: { ...evidence.decimals, volume24hUsd: "10000" } };
    const checks = evaluateMarketClauses([clause], [snapshot], now);
    expect(checks[0].result).toBe("REJECTED");
    expect(marketReviewAgrees(checks, [{ index: 0, passed: true }])).toBe(false);
    expect(marketReviewAgrees(checks, [{ index: 0, passed: false }])).toBe(true);
    expect(marketReviewAgrees(checks, [])).toBe(false);
  });
  it("supports the previous unambiguous volume floor template", () => {
    expect(parseSealedMarketClause(`COINGECKO_TOKEN:${mint} Pass only if the live CoinGecko 24-hour volume at verification is at least 10000 USD.`)?.version).toBe(0);
    expect(evaluateMarketClauses(["Review the submission"], [], now)).toEqual([]);
  });
});
