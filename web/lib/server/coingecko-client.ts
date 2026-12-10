import "server-only";
import { prisma } from "@/lib/db";

type Kind = "token" | "settlement_token" | "settlement_trades" | "new_pools" | "trending_pools" | "holders" | "ohlcv" | "entitlement";
const ORIGIN = "https://pro-api.coingecko.com";
const paths: Record<Kind, RegExp> = {
  token: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}(?:\?include=top_pools)?$/,
  settlement_token: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  settlement_trades: /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/trades$/,
  new_pools: /^\/onchain\/networks\/solana\/new_pools$/,
  trending_pools: /^\/onchain\/networks\/solana\/trending_pools$/,
  holders: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/top_holders\?holders=10$/,
  ohlcv: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/day\?limit=(7|30|90)&currency=usd&before_timestamp=\d{1,12}$/,
  entitlement: /^\/key$/,
};

export class CoinGeckoError extends Error {
  constructor(readonly status: number, readonly retryAfterMs = 0) {
    super(`CoinGecko request failed (${status}).`);
  }
}

const inFlight = new Map<string, Promise<CoinGeckoObservation>>();
const cache = new Map<string, { expires: number; value: CoinGeckoObservation }>();
let upstreamRetryAt = 0;
export type CoinGeckoObservation = { data: unknown; endpoint: string; retrievedAt: string };

function budget(value: string | undefined, fallback: number) {
  const limit = Number(value);
  return Number.isSafeInteger(limit) && limit > 0 ? limit : fallback;
}

async function reserve(kind: Kind, now: Date) {
  if (process.env.NODE_ENV === "test" || !process.env.DATABASE_URL) return;
  const date = now.toISOString().slice(0, 10);
  const dayLimit = budget(process.env.COINGECKO_DAILY_BUDGET, 400);
  const monthLimit = budget(process.env.COINGECKO_MONTHLY_BUDGET, 6000);
  const minuteLimit = budget(process.env.COINGECKO_MINUTE_BUDGET, 45);
  // Leave capacity for existing escrow if there is a burst of public research.
  const allowed = (limit: number) => kind.startsWith("settlement_") || kind === "entitlement"
    ? limit : Math.max(1, Math.floor(limit * 0.8));
  await prisma.$transaction(async tx => {
    for (const [key, limit] of [
      [`month:${date.slice(0, 7)}`, allowed(monthLimit)],
      [`day:${date}`, allowed(dayLimit)],
      [`minute:${now.toISOString().slice(0, 16)}`, allowed(minuteLimit)],
    ] as const) {
      const rows = await tx.$queryRaw<{ count: number }[]>`
        INSERT INTO "CoinGeckoUsage" ("key","count") VALUES (${key},1)
        ON CONFLICT ("key") DO UPDATE SET "count" = "CoinGeckoUsage"."count" + 1
        WHERE "CoinGeckoUsage"."count" < ${limit} RETURNING "count"
      `;
      if (!rows.length) throw new CoinGeckoError(429);
    }
    await tx.coinGeckoUsage.upsert({
      where: { key: `endpoint:${date}:${kind}` },
      update: { count: { increment: 1 } },
      create: { key: `endpoint:${date}:${kind}`, count: 1 },
    });
  });
}

async function request(path: string, kind: Kind): Promise<CoinGeckoObservation> {
  const secret = process.env.COINGECKO_API_KEY;
  if (!secret) throw new CoinGeckoError(503);
  if (upstreamRetryAt > Date.now()) throw new CoinGeckoError(429, upstreamRetryAt - Date.now());
  const endpoint = `${ORIGIN}/api/v3${path}`;
  await reserve(kind, new Date());
  const response = await fetch(endpoint, {
    headers: { "x-cg-pro-api-key": secret, accept: "application/json" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    const value = response.headers.get("retry-after");
    const delay = value === null ? 0 : /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
    if (response.status === 429 && process.env.NODE_ENV !== "test") {
      upstreamRetryAt = Date.now() + (Number.isFinite(delay) && delay > 0 ? delay : 60_000);
    }
    throw new CoinGeckoError(response.status, Number.isFinite(delay) ? Math.max(0, delay) : 0);
  }
  const data: unknown = await response.json();
  return { data, endpoint, retrievedAt: new Date().toISOString() };
}

export async function coinGeckoRequest(path: string, kind: Kind, ttlMs = 0) {
  if (!paths[kind].test(path)) throw new Error("CoinGecko endpoint is outside the allowlist.");
  // Settlement and account checks bypass cache and in-flight research requests.
  if (ttlMs === 0) return request(path, kind);
  const cached = cache.get(path);
  if (cached && cached.expires > Date.now()) return cached.value;
  const active = inFlight.get(path);
  if (active) return active;
  const pending = request(path, kind).then(result => {
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(path, { value: result, expires: Date.now() + ttlMs });
    return result;
  }).finally(() => inFlight.delete(path));
  inFlight.set(path, pending);
  return pending;
}
