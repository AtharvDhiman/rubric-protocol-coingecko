import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CG_BASE = "https://pro-api.coingecko.com/api/v3";

type CoinGeckoResponse = {
  data?: {
    id?: string;
    attributes?: Record<string, unknown>;
  };
  errors?: Array<{ title?: string; detail?: string }>;
};

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export async function GET(request: Request) {
  const mint = new URL(request.url).searchParams.get("mint")?.trim() ?? "";
  if (!SOLANA_MINT.test(mint)) {
    return NextResponse.json({ error: "Enter a valid Solana token mint address." }, { status: 400 });
  }

  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "Coingecko API is not configured on this deployment." }, { status: 503 });
  }

  try {
    const response = await fetch(`${CG_BASE}/onchain/networks/solana/tokens/${encodeURIComponent(mint)}?include=top_pools`, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
    const payload = (await response.json()) as CoinGeckoResponse;
    if (!response.ok) {
      const message = response.status === 404 ? "Coingecko has no indexed Solana token for this mint." : `Coingecko request failed (${response.status}).`;
      return NextResponse.json({ error: message }, { status: response.status === 404 ? 404 : 502 });
    }

    const attributes = payload.data?.attributes;
    if (!attributes) return NextResponse.json({ error: "Coingecko returned no token attributes." }, { status: 502 });

    const pools = Array.isArray(attributes.top_pools) ? attributes.top_pools : [];
    const pool = (pools[0] && typeof pools[0] === "object" ? pools[0] : {}) as Record<string, unknown>;
    const riskFlags: string[] = [];
    const liquidity = numberOrNull(attributes.total_reserve_in_usd) ?? numberOrNull(pool.reserve_in_usd);
    const volumeObject = attributes.volume_usd && typeof attributes.volume_usd === "object"
      ? attributes.volume_usd as Record<string, unknown>
      : undefined;
    const volume = numberOrNull(volumeObject?.h24) ?? numberOrNull(attributes.volume_usd_24h) ?? numberOrNull(pool.volume_usd_24h);
    if (liquidity === null) riskFlags.push("Liquidity data is unavailable; verify pool depth before relying on this token.");
    else if (liquidity < 25_000) riskFlags.push("Low reported pool liquidity (below $25,000) may increase slippage and exit risk.");
    if (numberOrNull(attributes.market_cap_usd) === null) riskFlags.push("Market capitalization is unavailable; treat valuation comparisons as incomplete.");
    if (volume !== null && liquidity !== null && liquidity > 0 && volume / liquidity > 10) {
      riskFlags.push("24-hour volume is over 10x reported liquidity; unusually high turnover warrants extra verification.");
    }

    return NextResponse.json({
      token: {
        mint,
        name: attributes.name ?? null,
        symbol: attributes.symbol ?? null,
        image: attributes.image_url ?? null,
        priceUsd: numberOrNull(attributes.price_usd),
        marketCapUsd: numberOrNull(attributes.market_cap_usd),
        fdvUsd: numberOrNull(attributes.fdv_usd),
        liquidityUsd: liquidity,
        volume24hUsd: volume,
        priceChange24h: numberOrNull((attributes.price_change_percentage as Record<string, unknown> | undefined)?.h24),
        poolAddress: pool.address ?? null,
        poolName: pool.name ?? null,
        tokenCreatedAt: attributes.created_at ?? null,
      },
      riskFlags,
      sources: [
        { label: "CoinGecko Onchain Token Info", url: `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}` },
        ...(pool.address ? [{ label: "Top pool", url: `https://www.geckoterminal.com/solana/pools/${encodeURIComponent(String(pool.address))}` }] : []),
      ],
      attribution: "Market and onchain data provided by CoinGecko API.",
      fetchedAt: new Date().toISOString(),
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not reach Coingecko. Check the mint address or try again shortly." }, { status: 502 });
  }
}

