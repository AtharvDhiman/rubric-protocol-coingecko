import "server-only";
import { prisma } from "@/lib/db";

type Kind = "token" | "settlement_token" | "settlement_trades" | "research_trades" | "new_pools" | "trending_pools" | "holders" | "ohlcv" | "pool_ohlcv" | "entitlement";
const origins = { pro: "https://pro-api.coingecko.com", demo: "https://api.coingecko.com" } as const;
type Provider = keyof typeof origins;
const demoKinds = new Set<Kind>(["token", "new_pools", "trending_pools", "pool_ohlcv", "research_trades"]);
const premiumKinds = new Set<Kind>(["holders", "ohlcv"]);
const COOLDOWN_KEY = "provider:cooldown";
const paths: Record<Kind, RegExp> = {
  token: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}(?:\?include=top_pools)?$/,
  settlement_token: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  settlement_trades: /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/trades$/,
  research_trades: /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/trades$/,
  new_pools: /^\/onchain\/networks\/solana\/new_pools$/,
  trending_pools: /^\/onchain\/networks\/solana\/trending_pools$/,
  holders: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/top_holders\?holders=10$/,
  ohlcv: /^\/onchain\/networks\/solana\/tokens\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/day\?limit=(7|30|90)&currency=usd&before_timestamp=\d{1,12}$/,
  pool_ohlcv: /^\/onchain\/networks\/solana\/pools\/[1-9A-HJ-NP-Za-km-z]{32,44}\/ohlcv\/day\?limit=30&currency=usd&before_timestamp=\d{1,12}&token=(base|quote)$/,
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
export type CoinGeckoObservation = { data: unknown; endpoint: string; retrievedAt: string; sourcePlan?: Provider; delivery?: "fresh-rest" | "cached-rest" | "shared-rest" };
const restrictedUntil = new Map<Kind, number>();

export function coinGeckoServiceProfile() {
  const demo = process.env.COINGECKO_MODE === "demo" || (!process.env.COINGECKO_API_KEY && Boolean(process.env.COINGECKO_DEMO_API_KEY));
  return { demo, conserve: demo || process.env.COINGECKO_CONSERVE === "true",
    premiumDisabled: demo || process.env.COINGECKO_DISABLE_PREMIUM === "true",
    fallbackConfigured: Boolean(process.env.COINGECKO_DEMO_API_KEY) };
}

function budget(value: string | undefined, fallback: number) {
  const limit = Number(value);
  return Number.isSafeInteger(limit) && limit > 0 ? limit : fallback;
}

export function coinGeckoAppLimits() {
  const conserve = coinGeckoServiceProfile().conserve;
  return { daily: budget(process.env.COINGECKO_DAILY_BUDGET, conserve ? 100 : 400),
    monthly: budget(process.env.COINGECKO_MONTHLY_BUDGET, conserve ? 2500 : 6000),
    minute: budget(process.env.COINGECKO_MINUTE_BUDGET, conserve ? 15 : 45) };
}

export function retryAfterMs(value: string | null, now: number) {
  if (value === null) return 0;
  const delay = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isFinite(delay) ? Math.max(0, Math.min(86_400_000, delay)) : 0;
}

async function reserve(kind: Kind, provider: Provider, now: Date) {
  if (process.env.NODE_ENV === "test" || !process.env.DATABASE_URL) return;
  const date = now.toISOString().slice(0, 10);
  const limits = coinGeckoAppLimits();
  // Leave capacity for existing escrow if there is a burst of public research.
  const allowed = (limit: number) => kind.startsWith("settlement_") || kind === "entitlement"
    ? limit : Math.max(1, Math.floor(limit * 0.8));
  await prisma.$transaction(async tx => {
    const cooldown = await tx.coinGeckoUsage.findUnique({ where: { key: COOLDOWN_KEY }, select: { blockedUntil: true } });
    if (cooldown?.blockedUntil && cooldown.blockedUntil > now) {
      throw new CoinGeckoError(429, cooldown.blockedUntil.getTime() - now.getTime());
    }
    const month = `month:${date.slice(0, 7)}`;
    const minute = `minute:${now.toISOString().slice(0, 16)}`;
    const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
    const nextMinute = (Math.floor(now.getTime() / 60_000) + 1) * 60_000;
    const reservations: [string, number, number][] = [
      [month, allowed(limits.monthly), nextMonth],
      [`day:${date}`, allowed(limits.daily), Date.parse(date) + 86_400_000],
      [minute, allowed(limits.minute), nextMinute],
    ];
    if (provider === "demo") {
      reservations.push([`demo:${month}`, 2500, nextMonth], [`demo:${minute}`, 15, nextMinute]);
    }
    for (const [key, limit, resetsAt] of reservations) {
      const rows = await tx.$queryRaw<{ count: number }[]>`
        INSERT INTO "CoinGeckoUsage" ("key","count") VALUES (${key},1)
        ON CONFLICT ("key") DO UPDATE SET "count" = "CoinGeckoUsage"."count" + 1
        WHERE "CoinGeckoUsage"."count" < ${limit} RETURNING "count"
      `;
      if (!rows.length) throw new CoinGeckoError(429, resetsAt - now.getTime());
    }
    await tx.coinGeckoUsage.upsert({
      where: { key: `endpoint:${date}:${kind}` },
      update: { count: { increment: 1 } },
      create: { key: `endpoint:${date}:${kind}`, count: 1 },
    });
  });
}

async function request(path: string, kind: Kind, provider: Provider): Promise<CoinGeckoObservation> {
  const secret = provider === "pro" ? process.env.COINGECKO_API_KEY : process.env.COINGECKO_DEMO_API_KEY;
  if (!secret) throw new CoinGeckoError(503);
  if (upstreamRetryAt > Date.now()) throw new CoinGeckoError(429, upstreamRetryAt - Date.now());
  const endpoint = `${origins[provider]}/api/v3${path}`;
  await reserve(kind, provider, new Date());
  let response: Response;
  try {
    response = await fetch(endpoint, {
      headers: { [provider === "pro" ? "x-cg-pro-api-key" : "x-cg-demo-api-key"]: secret, accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new CoinGeckoError(502);
  }
  if (!response.ok) {
    const now = Date.now();
    const delay = retryAfterMs(response.headers.get("retry-after"), now) || (response.status === 429 ? 60_000 : 0);
    if (response.status === 429 && process.env.NODE_ENV !== "test") {
      upstreamRetryAt = Math.max(upstreamRetryAt, now + delay);
      if (process.env.DATABASE_URL) {
        await prisma.$executeRaw`
          INSERT INTO "CoinGeckoUsage" ("key", "count", "blockedUntil") VALUES (${COOLDOWN_KEY}, 0, ${new Date(upstreamRetryAt)})
          ON CONFLICT ("key") DO UPDATE SET "blockedUntil" = GREATEST("CoinGeckoUsage"."blockedUntil", EXCLUDED."blockedUntil")
        `.catch(() => console.error("[coingecko] could not persist provider cooldown"));
      }
    }
    throw new CoinGeckoError(response.status, delay);
  }
  const data: unknown = await response.json().catch(() => { throw new CoinGeckoError(502); });
  return { data, endpoint, retrievedAt: new Date().toISOString(), sourcePlan: provider, delivery: "fresh-rest" };
}

async function requestWithCapability(path: string, kind: Kind) {
  const profile = coinGeckoServiceProfile();
  if (premiumKinds.has(kind) && (profile.premiumDisabled || (restrictedUntil.get(kind) ?? 0) > Date.now())) {
    throw new CoinGeckoError(403);
  }
  if (profile.demo) {
    if (!demoKinds.has(kind)) throw new CoinGeckoError(403);
    return request(path, kind, "demo");
  }
  const canFallback = profile.fallbackConfigured && demoKinds.has(kind);
  if (canFallback && (restrictedUntil.get(kind) ?? 0) > Date.now()) return request(path, kind, "demo");
  try {
    return await request(path, kind, "pro");
  } catch (error) {
    if (!(error instanceof CoinGeckoError)) throw error;
    const denied = error.status === 401 || error.status === 403;
    const unavailable = [500, 502, 503, 504].includes(error.status);
    if (denied && premiumKinds.has(kind)) restrictedUntil.set(kind, Date.now() + 15 * 60_000);
    if (!canFallback || (!denied && !unavailable)) throw error;
    const observation = await request(path, kind, "demo");
    restrictedUntil.set(kind, Date.now() + (denied ? 15 * 60_000 : 30_000));
    return observation;
  }
}

export async function checkCoinGeckoDemoRest() {
  if (!coinGeckoServiceProfile().fallbackConfigured) return { status: "unconfigured" } as const;
  const mint = "So11111111111111111111111111111111111111112";
  try {
    const sample = await request("/onchain/networks/solana/tokens/" + mint, "token", "demo");
    const data = sample.data as { data?: { attributes?: { address?: unknown } } } | null;
    if (data?.data?.attributes?.address !== mint) return { status: "unavailable" } as const;
    return { status: "observed", sourcePlan: sample.sourcePlan, endpoint: sample.endpoint, retrievedAt: sample.retrievedAt } as const;
  } catch (error) {
    if (error instanceof CoinGeckoError) {
      const status = error.status === 401 || error.status === 403 ? "denied" : error.status === 429 ? "rate_limited" : "unavailable";
      return { status, httpStatus: error.status };
    }
    return { status: "unavailable" } as const;
  }
}

export async function coinGeckoRequest(path: string, kind: Kind, ttlMs = 0) {
  if (!paths[kind].test(path)) throw new Error("CoinGecko endpoint is outside the allowlist.");
  // Settlement and account checks bypass cache and in-flight research requests.
  if (ttlMs === 0) return requestWithCapability(path, kind);
  const cacheKey = (coinGeckoServiceProfile().demo ? "demo:" : "pro:") + kind + ":" + path;
  const cached = cache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return { ...cached.value, delivery: "cached-rest" } as const;
  const active = inFlight.get(cacheKey);
  if (active) return { ...await active, delivery: "shared-rest" } as const;
  const pending = requestWithCapability(path, kind).then(result => {
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, { value: result, expires: Date.now() + ttlMs });
    return result;
  }).finally(() => inFlight.delete(cacheKey));
  inFlight.set(cacheKey, pending);
  return pending;
}
