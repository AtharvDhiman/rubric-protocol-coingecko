import { expect, it } from "vitest";
import { summarizePoolReserves } from "./pool-coverage";

it("measures reserve concentration across distinct observed pools and excludes unknown inputs", () => {
  const measured = summarizePoolReserves([
    { address: "first", reserveUsd: 90 }, { address: "second", reserveUsd: 10 },
    { address: "first", reserveUsd: 90 }, { address: "unknown", reserveUsd: null },
  ]);
  expect(measured).toEqual({ counted: 2, listed: 3, reserveUsd: 100, leadingSharePct: 90 });
});

it("leaves concentration unknown when the measured pool reserve is zero or absent", () => {
  expect(summarizePoolReserves([])).toEqual({ counted: 0, listed: 0, reserveUsd: null, leadingSharePct: null });
  expect(summarizePoolReserves([{ address: "pool", reserveUsd: 0 }]).leadingSharePct).toBeNull();
});
