import "server-only";
import { exactMarketDecimal, type MarketObservation } from "@/lib/market-policy";
import { coinGeckoRequest } from "@/lib/server/coingecko-client";

const TOKEN_MARKER = /\bCOINGECKO_TOKEN:([1-9A-HJ-NP-Za-km-z]{32,44})\b/g;
const MAX_TOKENS_PER_RULING = 5;

export interface CoinGeckoSolanaSnapshot extends MarketObservation {
  address: string;
  priceUsd: number;
  marketCapUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  fetchedAt: string;
  sourceUrl: string;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Only clauses that explicitly include COINGECKO_TOKEN:<mint> request live market evidence. */
export function coinGeckoAddressesFromClauses(clauses: string[]): string[] {
  const found = new Set<string>();
  for (const clause of clauses) {
    for (const match of clause.matchAll(TOKEN_MARKER)) {
      found.add(match[1]);
      if (found.size > MAX_TOKENS_PER_RULING) {
        throw new Error("A ruling can reference at most " + MAX_TOKENS_PER_RULING + " CoinGecko tokens.");
      }
    }
  }
  return [...found];
}

export function clausesRequestCoinGecko(clauses: string[]): boolean {
  return clauses.some((clause) => clause.includes("COINGECKO_TOKEN:"));
}

export async function fetchCoinGeckoSolanaSnapshot(address: string): Promise<CoinGeckoSolanaSnapshot> {
  const path = "/onchain/networks/solana/tokens/" + encodeURIComponent(address);
  const { data: payload, retrievedAt, endpoint } = await coinGeckoRequest(path, "settlement_token");
  const data = payload && typeof payload === "object" && "data" in payload
    ? (payload as { data?: { id?: string; attributes?: Record<string, unknown>; relationships?: { top_pools?: { data?: { id: string }[] } } } }).data
    : undefined;
  const attributes = data?.attributes;
  if (data?.id !== `solana_${address}` || attributes?.address !== address) {
    throw new Error("CoinGecko returned an unexpected token identity.");
  }
  const priceUsd = finiteNumber(attributes?.price_usd);
  if (priceUsd === null) throw new Error("CoinGecko did not return a current USD price for this Solana token.");

  const volumeUsd = attributes?.volume_usd;
  const rawVolume = volumeUsd && typeof volumeUsd === "object"
    ? (volumeUsd as Record<string, unknown>).h24
    : null;
  const poolReference = data?.relationships?.top_pools?.data?.[0]?.id;
  const poolAddress = typeof poolReference === "string" && /^solana_[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(poolReference)
    ? poolReference.slice(7) : null;
  const lastTrade = finiteNumber(attributes?.last_trade_timestamp);

  return {
    address,
    priceUsd,
    marketCapUsd: finiteNumber(attributes?.market_cap_usd),
    fdvUsd: finiteNumber(attributes?.fdv_usd),
    volume24hUsd: finiteNumber(rawVolume),
    decimals: {
      volume24hUsd: exactMarketDecimal(rawVolume),
      priceUsd: exactMarketDecimal(attributes?.price_usd),
      marketCapUsd: exactMarketDecimal(attributes?.market_cap_usd),
      fdvUsd: exactMarketDecimal(attributes?.fdv_usd),
      liquidityUsd: exactMarketDecimal(attributes?.total_reserve_in_usd),
    },
    poolAddress,
    lastTradeAt: lastTrade !== null && Number.isSafeInteger(lastTrade) && lastTrade >= 0 && lastTrade < 10_000_000_000
      ? new Date(lastTrade * 1000).toISOString() : null,
    endpoint,
    fetchedAt: retrievedAt,
    sourceUrl: "https://www.geckoterminal.com/solana/tokens/" + encodeURIComponent(address),
  };
}

export function marketUsd(value: number | null): string {
  return value === null ? "Unavailable" : "$" + String(value);
}

/** Numeric-only context: API metadata is deliberately excluded from the judge prompt. */
export function formatCoinGeckoEvidence(snapshots: CoinGeckoSolanaSnapshot[]): string {
  return snapshots.map((snapshot) => [
    "Token mint: " + snapshot.address,
    "Price (USD): " + marketUsd(snapshot.priceUsd),
    "Market cap (USD): " + marketUsd(snapshot.marketCapUsd),
    "Fully diluted valuation (USD): " + marketUsd(snapshot.fdvUsd),
    "24-hour volume (USD): " + marketUsd(snapshot.volume24hUsd),
    "Fetched at (UTC): " + snapshot.fetchedAt,
    "Data source: CoinGecko Onchain API; token page: " + snapshot.sourceUrl,
  ].join("\n")).join("\n\n");
}
