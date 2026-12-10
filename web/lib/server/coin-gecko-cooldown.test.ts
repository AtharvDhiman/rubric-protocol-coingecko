import { expect, it } from "vitest";
import { retryAfterMs } from "./coingecko-client";

it("accepts both supported Retry-After representations with a bounded delay", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  expect(retryAfterMs("60", now)).toBe(60_000);
  expect(retryAfterMs("Thu, 10 Dec 2026 12:00:15 GMT", now)).toBe(15_000);
  expect(retryAfterMs("9999999", now)).toBe(86_400_000);
  expect(retryAfterMs("bad", now)).toBe(0);
});
