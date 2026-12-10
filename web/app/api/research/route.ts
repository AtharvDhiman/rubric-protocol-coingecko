import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { readMintAuthorities } from "@/lib/server/research-mint";
import { readTokenEvidence } from "@/lib/server/research-evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CG_BASE = "https://pro-api.coingecko.com/api/v3";

type CoinGeckoResponse = {
  data?: {
    id?: string;
    attributes?: Record<string, unknown>;
    relationships?: { top_pools?: { data?: Array<{ id: string }> } };
  };
  included?: Array<{ id: string; type: string; attributes: Record<string, unknown> }>;
};

function validMint(mint: string) {
  if (!SOLANA_MINT.test(mint)) return false;
  try {
    return new PublicKey(mint).toBase58() === mint;
  } catch {
    return false;
  }
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export async function GET(request: Request) {
  const mint = new URL(request.url).searchParams.get("mint")?.trim() ?? "";
  if (!validMint(mint)) {
    return NextResponse.json({ error: "Enter a valid Solana token mint address." }, { status: 400 });
  }

  const key = process.env.COINGECKO_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "Coingecko API is not configured on this deployment." }, { status: 503 });
  }

  try {
    const mintAccount = readMintAuthorities(mint);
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

    const poolIds = payload.data?.relationships?.top_pools?.data ?? [];
    const pools = poolIds.slice(0, 5).flatMap(({ id }) => {
      const fields = payload.included?.find(item => item.id === id && item.type === "pool")?.attributes;
      if (!fields || typeof fields.address !== "string" || !validMint(fields.address)) return [];
      return [{
        address: fields.address,
        name: typeof fields.name === "string" ? fields.name : fields.address,
        reserveUsd: numberOrNull(fields.reserve_in_usd),
        volume24hUsd: numberOrNull((fields.volume_usd as Record<string, unknown> | undefined)?.h24),
        priceChange24h: numberOrNull((fields.price_change_percentage as Record<string, unknown> | undefined)?.h24),
        sourceUrl: `https://www.geckoterminal.com/solana/pools/${fields.address}`,
      }];
    });
    const pool = pools[0];
    const riskFlags: string[] = [];
    const liquidity = numberOrNull(attributes.total_reserve_in_usd);
    const volumeObject = attributes.volume_usd && typeof attributes.volume_usd === "object"
      ? attributes.volume_usd as Record<string, unknown>
      : undefined;
    const volume = numberOrNull(volumeObject?.h24);
    if (liquidity === null) riskFlags.push("Liquidity data is unavailable; verify pool depth before relying on this token.");
    else if (liquidity < 25_000) riskFlags.push("Low reported pool liquidity (below $25,000) may increase slippage and exit risk.");
    if (numberOrNull(attributes.market_cap_usd) === null) riskFlags.push("Market capitalization is unavailable; treat valuation comparisons as incomplete.");
    if (volume !== null && liquidity !== null && liquidity > 0 && volume / liquidity > 10) {
      riskFlags.push("24-hour volume is over 10× reported liquidity; unusually high turnover warrants extra verification.");
    }

    const fetchedAt = new Date().toISOString();
    const [authorities, evidence] = await Promise.all([mintAccount, readTokenEvidence(mint, key)]);
    return NextResponse.json({
      authorities,
      evidence,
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
        priceChange24h: pool?.priceChange24h ?? null,
        poolAddress: pool?.address ?? null,
        poolName: pool?.name ?? null,
        tokenCreatedAt: attributes.created_at ?? null,
      },
      pools,
      riskFlags,
      sources: [
        { label: "CoinGecko Onchain Token Info", url: `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}` },
        ...(pool ? [{ label: "Top pool", url: pool.sourceUrl }] : []),
      ],
      attribution: "Market and onchain data provided by CoinGecko API.",
      fetchedAt,
    }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not reach Coingecko. Check the mint address or try again shortly." }, { status: 502 });
  }
}
