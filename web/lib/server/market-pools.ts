import "server-only";
import { PublicKey } from "@solana/web3.js";
import { z } from "zod";
import { SOL_MINT_PATTERN, type PoolObservation } from "@/lib/market-scout";
import { summarizePoolReserves } from "@/lib/pool-coverage";
import { coinGeckoRequest, type CoinGeckoObservation } from "./coingecko-client";
import { readMintAuthorities } from "./research-mint";

const attributes = z.record(z.string(), z.unknown());
const poolSchema = z.object({
  type: z.literal("pool"),
  id: z.string(),
  attributes,
  relationships: z.object({ base_token: z.object({ data: z.object({ id: z.string() }) }) }),
});
const payloadSchema = z.object({ data: z.array(z.unknown()).max(100) });
const mapping = (value: unknown) => attributes.safeParse(value).data;
const amount = (value: unknown, signed = false) => {
  if (typeof value !== "number" && (typeof value !== "string" || !/^-?\d+(?:\.\d+)?(?:e-?\d+)?$/i.test(value))) return null;
  const num = Number(value);
  return Number.isFinite(num) && (signed || num >= 0) ? num : null;
};

export function isSolanaAddress(address: unknown): address is string {
  if (typeof address !== "string" || !SOL_MINT_PATTERN.test(address)) return false;
  try { return new PublicKey(address).toBase58() === address; } catch { return false; }
}

export function parseCoinGeckoPools(response: CoinGeckoObservation, discovery: "new" | "trending"): PoolObservation[] {
  const routes = payloadSchema.parse(response.data).data;
  const valid = routes.flatMap(value => {
    const { data } = poolSchema.safeParse(value);
    if (!data || !data.id.startsWith("solana_")) return [];
    const fields = data.attributes;
    const mintId = data.relationships.base_token.data.id;
    const mint = mintId.startsWith("solana_") ? mintId.slice(7) : null;
    const pool = fields.address;
    if (!isSolanaAddress(mint) || !isSolanaAddress(pool) || data.id !== `solana_${pool}`) return [];
    const activity = mapping(mapping(fields.transactions)?.h24);
    const buys = amount(activity?.buys);
    const sells = amount(activity?.sells);
    return [{
      network: "solana" as const, mint, pool,
      name: typeof fields.name === "string" ? fields.name.slice(0, 100) : pool,
      observedAt: response.retrievedAt, createdAt: typeof fields.pool_created_at === "string" ? fields.pool_created_at : null,
      liquidity: amount(fields.reserve_in_usd), volume: amount(mapping(fields.volume_usd)?.h24),
      price: amount(fields.base_token_price_usd), marketCap: amount(fields.market_cap_usd), fdv: amount(fields.fdv_usd),
      change24h: amount(mapping(fields.price_change_percentage)?.h24, true),
      transactions24h: buys === null || sells === null ? null : buys + sells,
      topHolderShare: null, mintAuthority: null, freezeAuthority: null, discovery,
      endpoint: response.endpoint, sourceDelivery: response.delivery, sourceUrl: `https://www.geckoterminal.com/solana/pools/${pool}`,
    }];
  });
  if (routes.length > 0 && valid.length === 0) throw new Error("No valid Solana pools in CoinGecko response.");
  return valid;
}

export async function discoverMarketPools(list: "new" | "trending") {
  const kind = list === "new" ? "new_pools" : "trending_pools";
  const data = await coinGeckoRequest(`/onchain/networks/solana/${kind}`, kind, 180_000);
  return parseCoinGeckoPools(data, list);
}

export async function enrichPool(pool: PoolObservation): Promise<PoolObservation> {
  const path = `/onchain/networks/solana/tokens/${pool.mint}/top_holders?holders=10`;
  const [authorities, holderResult] = await Promise.all([
    readMintAuthorities(pool.mint).catch(() => null),
    coinGeckoRequest(path, "holders", 300_000).catch(() => null),
  ]);
  const list = mapping(mapping(mapping(holderResult?.data)?.data)?.attributes)?.holders;
  const holders = z.array(z.object({ address: z.string(), percentage: z.union([z.string(), z.number()]) })).max(10).safeParse(list);
  const shares = holders.data?.map(item => amount(item.percentage)) ?? [];
  const sum = shares.reduce<number>((total, value) => total + (value ?? 0), 0);
  const share = shares.length && shares.every(value => value !== null) && sum <= 100 &&
    new Set(holders.data?.map(item => item.address)).size === shares.length ? sum : null;

  return { ...pool, topHolderShare: share,
    mintAuthority: authorities ? authorities.mintAuthority !== null : null,
    freezeAuthority: authorities ? authorities.freezeAuthority !== null : null,
    holderSource: `https://www.geckoterminal.com/solana/tokens/${pool.mint}`,
    authoritySource: `https://explorer.solana.com/address/${pool.mint}`,
  };
}

export async function observeWatchedMint(mint: string): Promise<PoolObservation> {
  if (!isSolanaAddress(mint)) throw new Error("Invalid Solana mint.");
  const response = await coinGeckoRequest(`/onchain/networks/solana/tokens/${mint}?include=top_pools`, "token", 60_000);
  const payload = mapping(response.data);
  const data = mapping(payload?.data);
  const fields = mapping(data?.attributes);
  if (data?.id !== `solana_${mint}` || fields?.address !== mint) throw new Error("Token identity mismatch.");
  const topPools = mapping(mapping(data?.relationships)?.top_pools)?.data;
  const related = z.array(z.object({ id: z.string() })).safeParse(topPools).data ?? [];
  const includes = z.array(z.object({ id: z.string(), type: z.string(), attributes })).safeParse(payload?.included).data ?? [];
  const observedPools = related.flatMap(({ id }) => {
    const pool = includes.find(item => item.id === id && item.type === "pool" &&
      isSolanaAddress(item.attributes.address) && id === `solana_${item.attributes.address}`);
    return pool ? [pool.attributes] : [];
  });
  const primary = observedPools[0];
  const reserves = observedPools.flatMap(pool => isSolanaAddress(pool.address) ?
    [{ address: pool.address, reserveUsd: amount(pool.reserve_in_usd) }] : []);
  const coverage = summarizePoolReserves(reserves);
  const poolCoverage = { ...coverage, listed: new Set(related.map(pool => pool.id)).size,
    poolIds: [...new Set(reserves.map(pool => pool.address))].sort() };
  if (!isSolanaAddress(primary?.address)) throw new Error("No verified pool for this token.");
  const counts = mapping(mapping(primary.transactions)?.h24);
  const buys = amount(counts?.buys);
  const sells = amount(counts?.sells);
  return enrichPool({
    network: "solana", mint, pool: primary.address, name: typeof fields.name === "string" ? fields.name.slice(0, 100) : mint,
    observedAt: response.retrievedAt, createdAt: typeof primary.pool_created_at === "string" ? primary.pool_created_at : null,
    liquidity: amount(primary.reserve_in_usd), volume: amount(mapping(primary.volume_usd)?.h24), price: amount(fields.price_usd),
    marketCap: amount(fields.market_cap_usd), fdv: amount(fields.fdv_usd),
    change24h: amount(mapping(primary.price_change_percentage)?.h24, true),
    transactions24h: buys === null || sells === null ? null : buys + sells,
    topHolderShare: null, mintAuthority: null, freezeAuthority: null, discovery: "watchlist", poolCoverage,
    endpoint: response.endpoint, sourceDelivery: response.delivery, sourceUrl: `https://www.geckoterminal.com/solana/pools/${primary.address}`,
  });
}
