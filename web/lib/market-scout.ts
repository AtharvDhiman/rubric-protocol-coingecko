import { z } from "./browser-zod";

export const MARKET_SCHEDULE_MS = 86_400_000;
export const SOL_MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const WATCHLIST_LIMIT = 4;
export const MONITORING_FOCUSES = ["emerging", "liquidity", "volume", "price", "holders", "pool_concentration", "risk", "verification"] as const;
export type MonitoringFocus = typeof MONITORING_FOCUSES[number];
export const MARKET_FACTORS = ["liquidity", "concentration", "priceMove", "activity", "age", "authorities", "turnover", "valuation"] as const;
type Factor = typeof MARKET_FACTORS[number];

const usd = z.number().finite().min(0).max(10 ** 14);
const weights = z.object({
  liquidity: z.number().int().min(1).max(50), concentration: z.number().int().min(1).max(50),
  priceMove: z.number().int().min(1).max(50), activity: z.number().int().min(1).max(50),
  age: z.number().int().min(1).max(50), authorities: z.number().int().min(1).max(50),
  turnover: z.number().int().min(1).max(50), valuation: z.number().int().min(1).max(50),
}).strict();

export const scoutSettingsSchema = z.object({
  minLiquidity: usd,
  maxLiquidity: usd.nullable(),
  maxMarketCap: usd.nullable(),
  maxFdv: usd.nullable(),
  maxPoolAgeDays: z.number().int().min(1).max(365).nullable(),
  minVolume: usd,
  minTrades: z.number().int().min(0).max(10_000_000),
  minAbsChange: z.number().finite().min(0).max(1000),
  maxTopHolderShare: z.number().min(0).max(100).nullable(),
  requireRevokedAuthorities: z.boolean(),
  liquidityDropPct: z.number().min(1).max(100),
  priceMovePct: z.number().min(1).max(500),
  volumeSpikeMultiplier: z.number().finite().min(1.1).max(20).optional(),
  holderAlertPct: z.number().finite().min(1).max(100).optional(),
  poolShareChangePoints: z.number().finite().min(1).max(100).optional(),
  riskChangePoints: z.number().int().min(1).max(100).optional(),
  monitoringFocus: z.enum(MONITORING_FOCUSES).optional(),
  weights,
}).strict().refine(x => x.maxLiquidity === null || x.minLiquidity <= x.maxLiquidity, { message: "Minimum liquidity exceeds maximum" });
export type ScoutSettings = z.infer<typeof scoutSettingsSchema>;

export const defaultScoutSettings: ScoutSettings = {
  minLiquidity: 0, maxLiquidity: null, maxMarketCap: null, maxFdv: null,
  maxPoolAgeDays: null, minVolume: 0, minTrades: 0, minAbsChange: 0, maxTopHolderShare: null,
  requireRevokedAuthorities: false, liquidityDropPct: 25, priceMovePct: 20,
  weights: { liquidity: 25, concentration: 20, priceMove: 10, activity: 5, age: 10, authorities: 15, turnover: 10, valuation: 5 },
};

export const watchlistSchema = z.array(z.string().regex(SOL_MINT_PATTERN)).max(WATCHLIST_LIMIT);
export const scoutConfigSchema = z.object({
  watchlist: watchlistSchema, intervalDays: z.number().int().min(1).max(30),
  intervalMinutes: z.number().int().min(15).max(1440).nullable().optional(),
  paused: z.boolean(), settings: scoutSettingsSchema, notificationsEnabled: z.boolean().optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
}).strict().refine(config => !config.settings.monitoringFocus || config.settings.monitoringFocus === "emerging" || config.watchlist.length > 0);

export type PoolObservation = {
  network: "solana";
  mint: string;
  pool: string;
  name: string;
  observedAt: string;
  createdAt: string | null;
  liquidity: number | null;
  volume: number | null;
  price: number | null;
  marketCap: number | null;
  fdv: number | null;
  change24h: number | null;
  transactions24h: number | null;
  topHolderShare: number | null;
  mintAuthority: boolean | null;
  freezeAuthority: boolean | null;
  discovery: "new" | "trending" | "watchlist";
  endpoint: string;
  sourceUrl: string;
  poolCoverage?: { counted: number; listed: number; leadingSharePct: number | null; poolIds: string[] };
  sourceDelivery?: "fresh-rest" | "cached-rest" | "shared-rest";
  holderSource?: string;
  authoritySource?: string;
};

const cap = (score: number) => Math.max(0, Math.min(100, score));
export function poolDays(pool: PoolObservation) {
  if (!pool.createdAt) return null;
  const milliseconds = Date.parse(pool.observedAt) - Date.parse(pool.createdAt);
  return Number.isFinite(milliseconds) && milliseconds >= 0 ? milliseconds / MARKET_SCHEDULE_MS : null;
}

export function riskAssessment(pool: PoolObservation, settings: ScoutSettings) {
  const { liquidity, topHolderShare, change24h, transactions24h, mintAuthority, freezeAuthority, volume, marketCap, fdv } = pool;
  const days = poolDays(pool);
  const signals: [Factor, number | null, string][] = [
    ["liquidity", liquidity === null ? null : cap(100 - liquidity / 500), "Lower USD reserves increase this depth-risk estimate."],
    ["concentration", topHolderShare === null ? null : cap(topHolderShare), "Combined share reported for the top addresses, which can include pools and custodians."],
    ["priceMove", change24h === null ? null : cap(Math.abs(change24h) * 2), "Absolute 24-hour price change is a movement proxy."],
    ["activity", transactions24h === null ? null : cap(100 - transactions24h / 2), "Few reported trades contribute more activity risk."],
    ["age", days === null ? null : cap(100 - days * 100 / 14), "Pools under fourteen days old have shorter trading histories."],
    ["authorities", mintAuthority === null || freezeAuthority === null ? null : (mintAuthority ? 55 : 0) + (freezeAuthority ? 45 : 0), "Active mint or freeze authorities are independently read from Solana."],
    ["turnover", volume === null || liquidity === null || liquidity <= 0 ? null : cap((volume / liquidity - 1) * 10), "High volume relative to reported reserves warrants inspection."],
    ["valuation", fdv === null || fdv <= 0 || marketCap === null ? null : cap(100 * (1 - marketCap / fdv)), "A larger FDV and market capitalization gap contributes more risk."],
  ];
  const factors = signals.map(([factor, score, explanation]) => ({
    factor, score: score === null ? null : Math.round(score), weight: settings.weights[factor], explanation,
  }));
  const observed = factors.filter(factor => factor.score !== null);
  const availableWeight = observed.reduce((total, item) => total + item.weight, 0);
  const coverage = Math.round(100 * availableWeight / factors.reduce((total, item) => total + item.weight, 0));
  const score = coverage < 40 ? null : Math.round(observed.reduce((total, item) => total + item.score! * item.weight, 0) / availableWeight);
  const quality = coverage >= 80 ? "strong" : coverage >= 40 ? "partial" : "insufficient";
  const classification = score === null ? "unknown" : score >= 70 ? "high" : score >= 40 ? "elevated" : "lower observed risk";
  return { version: 1, score, coverage, quality, classification, factors };
}

export function matchesScout(pool: PoolObservation, settings: ScoutSettings) {
  const min = (value: number | null, limit: number) => limit === 0 || (value !== null && value >= limit);
  const max = (value: number | null, limit: number | null) => limit === null || (value !== null && value <= limit);
  return min(pool.liquidity, settings.minLiquidity) && max(pool.liquidity, settings.maxLiquidity) &&
    max(pool.marketCap, settings.maxMarketCap) && max(pool.fdv, settings.maxFdv) &&
    min(pool.volume, settings.minVolume) && min(pool.transactions24h, settings.minTrades) &&
    min(pool.change24h === null ? null : Math.abs(pool.change24h), settings.minAbsChange) &&
    max(poolDays(pool), settings.maxPoolAgeDays) && max(pool.topHolderShare, settings.maxTopHolderShare) &&
    (!settings.requireRevokedAuthorities || (pool.mintAuthority === false && pool.freezeAuthority === false));
}

export function rankPool(pool: PoolObservation) {
  return Math.round(20 * Math.log10(1 + (pool.liquidity ?? 0)) + 15 * Math.log10(1 + (pool.volume ?? 0)) +
    10 * Math.log10(1 + (pool.transactions24h ?? 0)));
}

export function retryAt(attempt: number, now: number, random: number, minimumDelay = 0) {
  return new Date(now + Math.max(minimumDelay, Math.min(21_600_000, 120_000 * 2 ** Math.min(attempt, 10)) * (1 + random * 0.25)));
}

export function scoutSourceFailures(report: unknown) {
  if (!report || typeof report !== "object" || !("sourceFailures" in report)) return 0;
  return typeof report.sourceFailures === "number" ? report.sourceFailures : 0;
}
