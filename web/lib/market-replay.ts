export const UTC_DAY = 86_400;

export function replayDailyCloses(items: unknown, endExclusive: number, numberOfDays: number, threshold: number) {
  const byDay = new Map<number, number>();
  if (Array.isArray(items)) for (const row of items) {
    if (!Array.isArray(row)) continue;
    const [timestamp, , , , close] = row;
    if (Number.isSafeInteger(timestamp) && timestamp < endExclusive && timestamp >= endExclusive - numberOfDays * UTC_DAY &&
        timestamp % UTC_DAY === 0 && typeof close === "number" && Number.isFinite(close) && close > 0) {
      byDay.set(timestamp, close);
    }
  }
  const daily = [...byDay].sort(([a], [b]) => a - b).map(([timestamp, close], index, rows) => {
    const prior = rows[index - 1];
    const consecutive = prior && prior[0] === timestamp - UTC_DAY;
    const before = consecutive ? prior[1] : null;
    return {
      date: new Date(timestamp * 1000).toISOString().slice(0, 10), close, atOrAbove: close >= threshold,
      crossing: before !== null && (before >= threshold) !== (close >= threshold),
      returnPct: before === null ? null : (close / before - 1) * 100,
    };
  });
  const returns = daily.flatMap(day => day.returnPct === null ? [] : [day.returnPct]);
  const mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : 0;
  const dailyVolatilityPct = returns.length > 1
    ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)) : null;
  return { daily, dailyVolatilityPct, thresholdCrossings: daily.filter(day => day.crossing).length, missingDays: numberOfDays - daily.length };
}
