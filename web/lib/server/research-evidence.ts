import "server-only";
import type { HolderShare, PriceDay, TokenEvidence } from "@/lib/research-evidence";
import { coinGeckoRequest } from "./coingecko-client";

const baseUrl = "/onchain/networks/solana/tokens";
const daySeconds = 86_400;
const addressPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function researchAttributes(url: string, kind: "ohlcv" | "holders" | "pool_ohlcv") {
  try {
    const response = await coinGeckoRequest(url, kind, kind === "holders" ? 300_000 : 900_000);
    const payload = response.data as { data?: { attributes?: Record<string, unknown> } };
    const result = payload?.data?.attributes;
    return result && typeof result === "object" && !Array.isArray(result)
      ? { attributes: result, sourcePlan: response.sourcePlan, endpoint: response.endpoint }
      : null;
  } catch {
    return null;
  }
}

function parseHistory(items: unknown, today: number): PriceDay[] {
  if (!Array.isArray(items)) return [];

  const candles = new Map<number, PriceDay>();
  for (const item of items) {
    if (!Array.isArray(item)) continue;
    const [timestamp, , , , closeUsd, volumeUsd] = item;
    if (
      !Number.isSafeInteger(timestamp) ||
      timestamp < today - 30 * daySeconds ||
      timestamp >= today ||
      timestamp % daySeconds !== 0 ||
      typeof closeUsd !== "number" ||
      !Number.isFinite(closeUsd) ||
      closeUsd <= 0
    ) continue;
    candles.set(timestamp, { timestamp, closeUsd,
      ...(typeof volumeUsd === "number" && Number.isFinite(volumeUsd) && volumeUsd >= 0 ? { volumeUsd } : {}) });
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

export async function readTokenEvidence(mint: string, fallback?: { address: string; side: "base" | "quote" }): Promise<TokenEvidence> {
  const endpoint = `${baseUrl}/${encodeURIComponent(mint)}`;
  const tokenPage = `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}`;
  const today = Math.floor(Date.now() / 1000 / daySeconds) * daySeconds;
  const [history, holdings] = await Promise.all([
    researchAttributes(`${endpoint}/ohlcv/day?limit=30&currency=usd&before_timestamp=${today - 1}`, "ohlcv"),
    researchAttributes(`${endpoint}/top_holders?holders=10`, "holders"),
  ]);
  const tokenDays = parseHistory(history?.attributes.ohlcv_list, today);
  const poolHistory = tokenDays.length === 0 && fallback ? await researchAttributes(
    "/onchain/networks/solana/pools/" + fallback.address + "/ohlcv/day?limit=30&currency=usd&before_timestamp=" + (today - 1) + "&token=" + fallback.side,
    "pool_ohlcv") : null;
  const days = poolHistory ? parseHistory(poolHistory.attributes.ohlcv_list, today) : tokenDays;
  const entries = parseHolders(holdings?.attributes.holders);
  const sharePercent = entries.reduce((sum, entry) => sum + entry.percentage, 0);
  const updatedAt = holdings?.attributes.last_updated_at;
  return {
    history: days.length > 0 ? { days, sourceUrl: poolHistory && fallback ?
      "https://www.geckoterminal.com/solana/pools/" + fallback.address : tokenPage,
      poolAddress: poolHistory && fallback ? fallback.address : undefined,
      sourcePlan: (poolHistory ?? history)?.sourcePlan, endpoint: (poolHistory ?? history)?.endpoint } : null,
    holders: entries.length > 0 && sharePercent <= 100.01 ? {
      entries,
      sharePercent,
      updatedAt: typeof updatedAt === "string" && Number.isFinite(Date.parse(updatedAt)) ? updatedAt : null,
      sourceUrl: tokenPage,
    } : null,
  };
}
