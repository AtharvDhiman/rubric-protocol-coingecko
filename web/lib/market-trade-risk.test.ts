import { expect, it } from "vitest";
import { repeatedTradeIndicator } from "./market-trade-risk";

const seed = { mint: "fixture", source: "https://example.test/trades", observedAt: "2026-12-11T09:00:00Z" };
const sample = Array.from({ length: 25 }, (_, i) => ({
  type: "trade", id: "solana_row_" + i, attributes: {
    block_timestamp: "2026-12-11T08:45:00Z", from_token_address: seed.mint,
    to_token_address: "quote", from_token_amount: i < 10 ? (i % 2 ? "0001.000" : "1") : String(i),
  },
}));

it("calculates repeated exact mint size and direction from unique provider rows", () => {
  const result = repeatedTradeIndicator({ ...seed, data: { data: [...sample, sample[0]] } });
  expect(result).toMatchObject({ value: 40, severity: "elevated", coverage: "25 validated recent trades in one returned pool" });
});

it("leaves the indicator unavailable for stale, malformed or thin evidence", () => {
  expect(repeatedTradeIndicator({ ...seed, data: { data: sample.slice(0, 19) } }).value).toBeNull();
  expect(repeatedTradeIndicator({ ...seed, data: { data: sample.map(row => ({
    ...row, attributes: { ...row.attributes, block_timestamp: "bad", from_token_amount: "Infinity" },
  })) } }).value).toBeNull();
  expect(repeatedTradeIndicator({ ...seed, observedAt: "2026-12-11T10:00:00Z", data: { data: sample } }).value).toBeNull();
});
