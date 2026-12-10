import "server-only";
import type { HolderShare, PriceDay, TokenEvidence } from "@/lib/research-evidence";

const baseUrl = "https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens";
const daySeconds = 86_400;
const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function attributes(url: string, key: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
      signal: AbortSignal.timeout(6_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const result = payload?.data?.attributes;
    return result && typeof result === "object" && !Array.isArray(result) ? result : null;
  } catch {
    return null;
  }
}

function parseHistory(items: unknown, today: number): PriceDay[] {
  if (!Array.isArray(items)) return [];

  const candles = new Map<number, PriceDay>();
  for (const item of items) {
    if (!Array.isArray(item)) continue;
    const [timestamp, , , , closeUsd] = item;
    if (
      !Number.isSafeInteger(timestamp) ||
      timestamp < today - 30 * daySeconds ||
      timestamp >= today ||
      timestamp % daySeconds !== 0 ||
      typeof closeUsd !== "number" ||
      !Number.isFinite(closeUsd) ||
      closeUsd <= 0
    ) continue;
    candles.set(timestamp, { timestamp, closeUsd });
  }
  return [...candles.values()].sort((a, b) => a.timestamp - b.timestamp);
}

function parseHolders(items: unknown): HolderShare[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  const entries: HolderShare[] = [];
  const seen = new Set<string>();
  for (const item of items.slice(0, 10)) {
    const address = item?.address;
    const share = item?.percentage;
    const percentage = (typeof share === "number" || (typeof share === "string" && share.trim()))
      ? Number(share)
      : NaN;
    if (
      typeof address !== "string" ||
      !addressPattern.test(address) ||
      seen.has(address) ||
      !Number.isFinite(percentage) ||
      percentage < 0 ||
      percentage > 100
    ) return [];

    seen.add(address);
    entries.push({ address, percentage, label: typeof item.label === "string" ? item.label : null });
  }
  return entries;
}

export async function readTokenEvidence(mint: string, key: string): Promise<TokenEvidence> {
  const endpoint = `${baseUrl}/${encodeURIComponent(mint)}`;
  const tokenPage = `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}`;
  const today = Math.floor(Date.now() / 1000 / daySeconds) * daySeconds;
  const [history, holdings] = await Promise.all([
    attributes(`${endpoint}/ohlcv/day?limit=30&currency=usd&before_timestamp=${today - 1}`, key),
    attributes(`${endpoint}/top_holders?holders=10`, key),
  ]);
  const days = parseHistory(history?.ohlcv_list, today);
  const entries = parseHolders(holdings?.holders);
  const sharePercent = entries.reduce((sum, entry) => sum + entry.percentage, 0);
  const updatedAt = holdings?.last_updated_at;
  return {
    history: days.length > 0 ? { days, sourceUrl: tokenPage } : null,
    holders: entries.length > 0 && sharePercent <= 100.01 ? {
      entries,
      sharePercent,
      updatedAt: typeof updatedAt === "string" && Number.isFinite(Date.parse(updatedAt)) ? updatedAt : null,
      sourceUrl: tokenPage,
    } : null,
  };
}
