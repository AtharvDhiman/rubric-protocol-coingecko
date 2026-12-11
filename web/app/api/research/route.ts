import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { readMintAuthorities } from "@/lib/server/research-mint";
import { readTokenEvidence } from "@/lib/server/research-evidence";
import { CoinGeckoError, coinGeckoRequest } from "@/lib/server/coingecko-client";
import { summarizePoolReserves } from "@/lib/pool-coverage";
import { marketRiskIndicators } from "@/lib/market-risk";
import { claimResearchRead } from "@/lib/server/research-budget";
import { repeatedTradeIndicator } from "@/lib/market-trade-risk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type CoinGeckoResponse = {
  data?: {
    id?: string;
    attributes?: Record<string, unknown>;
    relationships?: { top_pools?: { data?: Array<{ id: string }> } };
  };
  included?: Array<{ id: string; type: string; attributes: Record<string, unknown>;
    relationships?: { base_token?: { data?: { id?: string } }; quote_token?: { data?: { id?: string } } } }>;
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

  const key = process.env.COINGECKO_API_KEY || process.env.COINGECKO_DEMO_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "Coingecko API is not configured on this deployment." }, { status: 503 });
  }

  try {
    if (!await claimResearchRead(request)) {
      return NextResponse.json({ error: "Research request limit reached. Try again next UTC hour." }, { status: 429 });
    }
    const mintAccount = readMintAuthorities(mint);
    const observation = await coinGeckoRequest(`/onchain/networks/solana/tokens/${mint}?include=top_pools`, "token", 60_000);
    const payload = observation.data as CoinGeckoResponse;

    const attributes = payload?.data?.attributes;
    if (payload?.data?.id !== `solana_${mint}` || attributes?.address !== mint) {
      return NextResponse.json({ error: "CoinGecko could not confirm the requested Solana token." }, { status: 502 });
    }

    const poolIds = payload.data?.relationships?.top_pools?.data ?? [];
    const pools = poolIds.slice(0, 5).flatMap(({ id }) => {
      const included = payload.included?.find(item => item.id === id && item.type === "pool");
      const fields = included?.attributes;
      if (!fields || typeof fields.address !== "string" || !validMint(fields.address) || id !== `solana_${fields.address}`) return [];
      const tokenSide = included?.relationships?.base_token?.data?.id === "solana_" + mint ? "base" as const
        : included?.relationships?.quote_token?.data?.id === "solana_" + mint ? "quote" as const : null;
      return [{
        address: fields.address, tokenSide,
        name: typeof fields.name === "string" ? fields.name : fields.address,
        reserveUsd: numberOrNull(fields.reserve_in_usd),
        tokenPriceUsd: tokenSide === "base" ? numberOrNull(fields.base_token_price_usd)
          : tokenSide === "quote" ? numberOrNull(fields.quote_token_price_usd) : null,
        volume24hUsd: numberOrNull((fields.volume_usd as Record<string, unknown> | undefined)?.h24),
        priceChange24h: numberOrNull((fields.price_change_percentage as Record<string, unknown> | undefined)?.h24),
        sourceUrl: `https://www.geckoterminal.com/solana/pools/${fields.address}`,
      }];
    });
    const pool = pools[0];
    const poolCoverage = summarizePoolReserves(pools);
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
    if (poolCoverage.counted >= 2 && poolCoverage.leadingSharePct !== null && poolCoverage.leadingSharePct >= 80) {
      riskFlags.push("At least 80% of measured reserve across the returned pools is concentrated in one pool.");
    }

    const fetchedAt = observation.retrievedAt;
    const tradesPath = pool && "/onchain/networks/solana/pools/" + pool.address + "/trades";
    const [authorities, evidence, trades] = await Promise.all([mintAccount,
      readTokenEvidence(mint, pool?.tokenSide ? { address: pool.address, side: pool.tokenSide } : undefined),
      tradesPath ? coinGeckoRequest(tradesPath, "research_trades", 180_000).catch(() => null) : null,
    ]);
    const repeatedTrades = repeatedTradeIndicator({ mint, data: trades?.data, observedAt: trades?.retrievedAt ?? fetchedAt,
      source: trades?.endpoint ?? (tradesPath ? new URL("/api/v3" + tradesPath, observation.endpoint).href : observation.endpoint),
    });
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
      poolCoverage,
      riskFlags,
      indicators: [...marketRiskIndicators({ source: observation.endpoint, observedAt: fetchedAt,
          historySource: observation.endpoint.split("/solana/")[0] + "/solana/" +
          (evidence?.history?.poolAddress ? "pools/" + evidence.history.poolAddress : "tokens/" + mint) + "/ohlcv/day",
        liquidity, volume, prices: pools.map(entry => entry.tokenPriceUsd), leadingShare: poolCoverage.leadingSharePct,
        measuredPools: poolCoverage.counted, listedPools: new Set(poolIds.slice(0, 5).map(entry => entry.id)).size,
        days: evidence?.history?.days ?? [],
      }), repeatedTrades],
      sources: [
        { label: "CoinGecko Onchain Token Info", url: `https://www.geckoterminal.com/solana/tokens/${encodeURIComponent(mint)}` },
        ...(pool ? [{ label: "Top pool", url: pool.sourceUrl }] : []),
      ],
      attribution: "Market and onchain data provided by CoinGecko API.",
      fetchedAt,
      sourcePlan: observation.sourcePlan,
      delivery: observation.delivery,
    }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof CoinGeckoError && [404, 429].includes(error.status)) {
      return NextResponse.json({ error: error.status === 404 ? "CoinGecko has no indexed Solana token for this mint." : "Market data is rate limited. Try again later." }, { status: error.status });
    }
    return NextResponse.json({ error: "Could not reach Coingecko. Check the mint address or try again shortly." }, { status: 502 });
  }
}
