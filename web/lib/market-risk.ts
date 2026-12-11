import type { PriceDay } from "./research-evidence";

export type RiskIndicator = {
  id: string;
  label: string;
  value: number | null;
  threshold: number;
  unit: "%" | "×" | "points";
  methodology: string;
  limitation: string;
  source: string;
  observedAt: string;
  coverage: string;
  severity: "unavailable" | "observed" | "elevated";
};

const nonnegative = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export function safeRatio(numerator: number | null, denominator: number | null) {
  if (!nonnegative(numerator) || !nonnegative(denominator) || denominator === 0) return null;
  const result = numerator / denominator;
  return Number.isFinite(result) ? result : null;
}

type MarketRiskInputs = {
  source: string;
  historySource?: string;
  observedAt: string;
  liquidity: number | null;
  volume: number | null;
  prices: (number | null)[];
  leadingShare: number | null;
  measuredPools: number;
  listedPools: number;
  days: PriceDay[];
};

export function marketRiskIndicators(input: MarketRiskInputs, now = Date.now()): RiskIndicator[] {
  const seen = Date.parse(input.observedAt);
  const fresh = Number.isFinite(seen) && seen <= now + 30_000 && now - seen <= 30 * 60_000;
  const prices = input.prices.filter(nonnegative).filter(price => price > 0);
  const ratio = prices.length >= 2 ? safeRatio(Math.max(...prices), Math.min(...prices)) : null;
  const days = input.days.filter(day => nonnegative(day.volumeUsd) &&
    Number.isSafeInteger(day.timestamp) && day.timestamp * 1000 <= now - 86_400_000)
    .sort((a, b) => a.timestamp - b.timestamp).slice(-8);
  const latest = days.at(-1);
  const history = days.slice(0, -1).map(day => day.volumeUsd!).sort((a, b) => a - b);
  const half = Math.floor(history.length / 2);
  const median = history.length % 2 ? history[half] : (history[half - 1] + history[half]) / 2;
  const timelyCandle = latest && now - latest.timestamp * 1000 <= 48 * 3_600_000;
  const volumeChange = timelyCandle && history.length >= 3 ? safeRatio(latest.volumeUsd ?? null, median) : null;

  const rule = (id: string, label: string, value: number | null, threshold: number, unit: RiskIndicator["unit"],
    coverage: string, methodology: string, limitation: string, source = input.source, observedAt = input.observedAt) => {
    const measured = nonnegative(value) ? value : null;
    return { id, label, value: measured, threshold, unit, coverage, methodology, limitation, source, observedAt,
      severity: measured === null ? "unavailable" as const : measured >= threshold ? "elevated" as const : "observed" as const };
  };
  return [
    rule("turnover", "24h volume relative to reported reserve", fresh ? safeRatio(input.volume, input.liquidity) : null,
      10, "×", "Matched reserve and volume in one observation", "Divide the reported 24h USD volume by the reported USD reserve.",
      "Reserve is a snapshot. Volume is a rolling window and can reflect genuine bursts of trading."),
    rule("divergence", "Cross-pool price divergence", fresh && ratio !== null ? (ratio - 1) * 100 : null, 5, "%",
      prices.length + " pools with a verified price for this mint", "Compare the highest and lowest USD prices in the same provider response.",
      "The returned pools are a subset. The observation excludes pools where the token side or price is missing."),
    rule("largest-pool", "Reserve concentration", fresh && input.measuredPools >= 2 ? input.leadingShare : null, 80, "%",
      input.measuredPools + " of " + input.listedPools + " returned pools had a reserve", "Divide the largest known reserve by the total known reserve in the returned pools.",
      "The share describes the observed subset and cannot determine the total cross-DEX share."),
    rule("daily-volume", "Completed-day volume spike", volumeChange, 3, "×", history.length + " prior completed candles",
      "Compare the latest completed UTC candle's volume with the median of its previous available daily candles.",
      "The provider selects the underlying pool. Days can be missing and the selected pool can change.",
      input.historySource ?? input.source, latest ? new Date(latest.timestamp * 1000).toISOString() : input.observedAt),
  ];
}
