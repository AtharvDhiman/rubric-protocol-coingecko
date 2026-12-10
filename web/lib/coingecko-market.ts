import "server-only";

const TOKEN_MARKER = /\bCOINGECKO_TOKEN:([1-9A-HJ-NP-Za-km-z]{32,44})\b/g;
const MAX_TOKENS_PER_RULING = 5;

export interface CoinGeckoSolanaSnapshot {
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
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) throw new Error("COINGECKO_API_KEY is not configured.");

  const endpoint = new URL("https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/" + encodeURIComponent(address));
  const response = await fetch(endpoint, {
    headers: { "x-cg-pro-api-key": apiKey, accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("CoinGecko API request failed with status " + response.status + ".");

  const payload: unknown = await response.json();
  const data = payload && typeof payload === "object" && "data" in payload
    ? (payload as { data?: { attributes?: Record<string, unknown> } }).data
    : undefined;
  const attributes = data?.attributes;
  const priceUsd = finiteNumber(attributes?.price_usd);
  if (priceUsd === null) throw new Error("CoinGecko did not return a current USD price for this Solana token.");

  const volumeUsd = attributes?.volume_usd;
  const volume24hUsd = volumeUsd && typeof volumeUsd === "object"
    ? finiteNumber((volumeUsd as Record<string, unknown>).h24)
    : null;

  return {
    address,
    priceUsd,
    marketCapUsd: finiteNumber(attributes?.market_cap_usd),
    fdvUsd: finiteNumber(attributes?.fdv_usd),
    volume24hUsd,
    fetchedAt: new Date().toISOString(),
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
