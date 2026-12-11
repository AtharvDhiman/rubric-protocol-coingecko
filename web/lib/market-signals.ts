import { MARKET_SCHEDULE_MS, type PoolObservation, type ScoutSettings } from "./market-scout";

export type MarketSignal = {
  code: string;
  label: string;
  value: number | null;
  threshold: number | null;
  unit: "USD" | "%" | "points" | "×" | null;
  severity: "watch" | "high";
  baselineAt?: string;
};

const valid = (value: number | null | undefined): value is number => value != null && Number.isFinite(value);

export function comparableObservation(now: PoolObservation, prior: PoolObservation | null) {
  if (!prior || now.mint !== prior.mint || now.network !== prior.network || now.pool !== prior.pool) return null;
  const separation = Date.parse(now.observedAt) - Date.parse(prior.observedAt);
  return separation > 0 && separation <= 7 * MARKET_SCHEDULE_MS ? prior : null;
}

function concentrationShift(current: PoolObservation, prior: PoolObservation | null) {
  if (!prior) return null;
  const a = current.poolCoverage;
  const b = prior.poolCoverage;
  if (!a || !b || a.counted < 2 || a.counted !== a.listed || b.counted !== b.listed ||
      a.poolIds.join(",") !== b.poolIds.join(",") || !valid(a.leadingSharePct) || !valid(b.leadingSharePct)) return null;
  return Math.abs(a.leadingSharePct - b.leadingSharePct);
}

export function evaluateMonitoringSignals(
  pool: PoolObservation, previous: PoolObservation | null, settings: ScoutSettings,
  match: boolean, score: number | null, priorScore: number | null,
): MarketSignal[] {
  const focus = settings.monitoringFocus;
  const any = !focus;
  const baseline = comparableObservation(pool, previous);
  const signals: MarketSignal[] = [];
  const add = (code: string, label: string, value: MarketSignal["value"], threshold: MarketSignal["threshold"],
    unit: MarketSignal["unit"], severity: MarketSignal["severity"], relative = false) =>
    signals.push({ code, label, value, threshold, unit, severity, ...(relative && baseline ? { baselineAt: baseline.observedAt } : {}) });

  if ((any || focus === "emerging") && match && !previous) {
    add("new-match", "New matching token", pool.liquidity, settings.minLiquidity, "USD", "watch");
  }
  if ((any || focus === "liquidity") && valid(pool.liquidity) && pool.liquidity < 25_000) {
    add("thin-liquidity", "Thin reported pool liquidity", pool.liquidity, 25_000, "USD", "watch");
  }
  if ((any || focus === "price") && valid(pool.change24h) && Math.abs(pool.change24h) >= settings.priceMovePct) {
    add("price", "Significant 24h price movement", pool.change24h, settings.priceMovePct, "%", "watch");
  }
  const drop = valid(baseline?.liquidity) && baseline.liquidity > 0 && valid(pool.liquidity)
    ? 100 * (1 - pool.liquidity / baseline.liquidity) : null;
  if ((any || focus === "liquidity") && valid(drop) && drop >= settings.liquidityDropPct) {
    add("reserve-drop", "Reserve fell since prior run", drop, settings.liquidityDropPct, "%", "high", true);
  }
  const volumeRatio = valid(baseline?.volume) && baseline.volume > 0 && valid(pool.volume) ? pool.volume / baseline.volume : null;
  const volumeThreshold = settings.volumeSpikeMultiplier ?? 2;
  if ((any || focus === "volume" || focus === "verification") && valid(volumeRatio) && volumeRatio >= volumeThreshold) {
    add("volume-spike", "24h volume grew since prior run", volumeRatio, volumeThreshold, "×", "watch", true);
  }
  const holderThreshold = settings.holderAlertPct ?? 50;
  if (focus === "holders" && valid(pool.topHolderShare) && pool.topHolderShare >= holderThreshold) {
    add("holder-share", "Reported top addresses meet the configured supply-share threshold", pool.topHolderShare, holderThreshold, "%", "high");
  }
  const shareChange = valid(pool.topHolderShare) && valid(baseline?.topHolderShare)
    ? Math.abs(pool.topHolderShare - baseline.topHolderShare) : null;
  if (focus === "holders" && valid(shareChange) && shareChange >= 10) {
    add("holder-shift", "Reported top-address supply share changed", shareChange, 10, "points", "watch", true);
  }
  const tradeRatio = valid(pool.transactions24h) && valid(baseline?.transactions24h) && baseline.transactions24h >= 10
    ? pool.transactions24h / baseline.transactions24h : null;
  if ((any || focus === "volume") && valid(tradeRatio) && tradeRatio >= 3) {
    add("trade-frequency", "Reported trading frequency rose since prior run", tradeRatio, 3, "×", "watch", true);
  }
  const poolShift = concentrationShift(pool, baseline);
  const poolThreshold = settings.poolShareChangePoints ?? 10;
  if (focus === "pool_concentration" && valid(poolShift) && poolShift >= poolThreshold) {
    add("pool-share", "Largest reported pool share changed", poolShift, poolThreshold, "points", "watch", true);
  }
  const scoreShift = valid(priorScore) && valid(score) && baseline &&
    (baseline.topHolderShare === null) === (pool.topHolderShare === null) &&
    (baseline.mintAuthority === null) === (pool.mintAuthority === null) &&
    (baseline.freezeAuthority === null) === (pool.freezeAuthority === null) ? Math.abs(priorScore - score) : null;
  const riskThreshold = settings.riskChangePoints ?? 15;
  if ((any || focus === "risk") && valid(scoreShift) && scoreShift >= riskThreshold) {
    add("risk-score", "Risk score changed on comparable observations", scoreShift, riskThreshold, "points", "watch", true);
  }
  return signals;
}
