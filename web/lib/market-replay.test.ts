import { expect, it } from "vitest";
import { replayDailyCloses, UTC_DAY } from "./market-replay";
it("excludes unclosed and future candles and does not cross an unknown gap", () => {
  const end = 10 * UTC_DAY;
  const rows = [[7 * UTC_DAY, 0, 0, 0, 1], [9 * UTC_DAY, 0, 0, 0, 3], [10 * UTC_DAY, 0, 0, 0, 10]];
  expect(replayDailyCloses(rows, end, 4, 2)).toMatchObject({ thresholdCrossings: 0, missingDays: 2, dailyVolatilityPct: null });
});
it("detects a crossing using consecutive completed observations", () => {
  const end = 10 * UTC_DAY;
  expect(replayDailyCloses([[8 * UTC_DAY, 0, 0, 0, 1], [9 * UTC_DAY, 0, 0, 0, 3]], end, 2, 2).thresholdCrossings).toBe(1);
});
