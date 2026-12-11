import "server-only";
import { Prisma, type MarketAgent } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { ScoutTrigger } from "@/lib/scout-clock";
import { WATCHLIST_LIMIT, defaultScoutSettings, matchesScout, rankPool, retryAt, riskAssessment, scoutSettingsSchema, type PoolObservation } from "@/lib/market-scout";
import { acquireAutomationLease, releaseAutomationLease } from "./automation-lease";
import { CoinGeckoError } from "./coingecko-client";
import { discoverMarketPools, enrichPool, observeWatchedMint } from "./market-pools";
import { marketNotificationEvents } from "./scout-notifications";
import { retainScoutHistory } from "./scout-retention";

export const PUBLIC_SCOUT = "public-scout";
export const SCOUT_LEASE = "market-scout:cron";
export const SCOUT_HEARTBEAT = "market-scout";
const MAX_ATTEMPTS = 3;
const STALE_RUN_MS = 6 * 60_000;
const OWNERS_PER_TICK = 3;
const FAST_OWNERS_PER_TICK = 6;
const TICK_BUDGET_MS = 80_000;

function tickLimit() {
  const limit = Number(process.env.SCOUT_MAX_AGENTS_PER_TICK);
  return Number.isInteger(limit) && limit >= 1 && limit <= 10 ? limit : FAST_OWNERS_PER_TICK;
}

export async function ensurePublicScout() {
  return prisma.marketAgent.upsert({
    where: { id: PUBLIC_SCOUT },
    update: {},
    create: {
      id: PUBLIC_SCOUT,
      intervalMinutes: 120,
      watchlist: ["8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump"],
      settings: defaultScoutSettings,
    },
  });
}

function uniquePools(pools: PoolObservation[]) {
  const top = new Map<string, PoolObservation>();
  for (const pool of pools.sort((a, b) => rankPool(b) - rankPool(a) || a.pool.localeCompare(b.pool))) {
    if (!top.has(pool.mint)) top.set(pool.mint, pool);
  }
  return [...top.values()];
}

function previousPool(prior: unknown) {
  return prior && typeof prior === "object" && "pool" in prior
    ? (prior as { pool: PoolObservation }).pool : null;
}

async function collect(agent: MarketAgent) {
  const settings = scoutSettingsSchema.parse(agent.settings);
  const includeDiscovery = !settings.monitoringFocus || settings.monitoringFocus === "emerging";
  const [newPools, trendingPools, ...watchResults] = await Promise.allSettled([
    includeDiscovery ? discoverMarketPools("new") : Promise.resolve([]),
    includeDiscovery ? discoverMarketPools("trending") : Promise.resolve([]),
    ...agent.watchlist.slice(0, WATCHLIST_LIMIT).map(observeWatchedMint),
  ]);
  const watched = watchResults.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  const firstWatchFailure = watchResults.find(result => result.status === "rejected");
  if (watched.length === 0 && firstWatchFailure?.status === "rejected") throw firstWatchFailure.reason;
  if (watched.length === 0 && newPools.status === "rejected" && trendingPools.status === "rejected") throw newPools.reason;
  const fromSources = [...(newPools.status === "fulfilled" ? newPools.value : []),
    ...(trendingPools.status === "fulfilled" ? trendingPools.value : [])];
  // Discovery candidates have a bounded enrichment budget. Watched tokens use
  // their own pool observations and take precedence in the persisted report.
  const watchSet = new Set(watched.map(pool => pool.mint));
  const candidates = uniquePools(fromSources).filter(pool => !watchSet.has(pool.mint));
  const basic = { ...settings, maxTopHolderShare: null, requireRevokedAuthorities: false };
  const screened = candidates.filter(pool => matchesScout(pool, basic)).slice(0, 16);
  const enriched = await Promise.all(screened.slice(0, 4).map(enrichPool));
  const poolSource = [...watched, ...enriched, ...screened.slice(4)];
  const priorRows = poolSource.length > 0 ? await prisma.$queryRaw<{ mint: string; evidence: Prisma.JsonValue; risk: number | null }[]>`
    SELECT requested.mint, prior.evidence, prior.risk
    FROM unnest(ARRAY[${Prisma.join(poolSource.map(pool => pool.mint))}]::text[]) AS requested(mint)
    JOIN LATERAL (
      SELECT snapshot.evidence, snapshot.risk
      FROM "MarketSnapshot" AS snapshot
      JOIN "MarketRun" AS run ON run.id = snapshot."runId"
      WHERE snapshot.network = 'solana' AND snapshot.mint = requested.mint AND run."agentId" = ${agent.id}
      ORDER BY snapshot."observedAt" DESC, snapshot."runId" DESC
      LIMIT 1
    ) AS prior ON true
  ` : [];
  const previousByMint = new Map(priorRows.map(row => [row.mint, row]));
  const results = [];
  for (const pool of poolSource) {
    const risk = riskAssessment(pool, settings);
    const prior = previousByMint.get(pool.mint);
    const previous = previousPool(prior?.evidence);
    const alerts: string[] = [];
    const match = matchesScout(pool, settings);
    const focus = settings.monitoringFocus;
    if ((!focus || focus === "emerging") && match && !previous) alerts.push("New matching token");
    if ((!focus || focus === "liquidity") && pool.liquidity !== null && pool.liquidity < 25_000) alerts.push("Thin reported pool liquidity");
    if (!focus && pool.change24h !== null && Math.abs(pool.change24h) >= settings.priceMovePct) alerts.push("Significant 24h price movement");
    if ((!focus || focus === "liquidity") && previous?.pool === pool.pool && previous.liquidity && pool.liquidity !== null &&
      100 * (1 - pool.liquidity / previous.liquidity) >= settings.liquidityDropPct) alerts.push("Reserve fell since prior run");
    if ((!focus || focus === "volume" || focus === "verification") && previous?.pool === pool.pool && previous.volume &&
      pool.volume !== null && pool.volume >= previous.volume * 2) alerts.push("24h volume doubled since prior run");
    if (focus === "holders" && pool.topHolderShare !== null && pool.topHolderShare >= 50) alerts.push("Reported top holders account for at least 50% of supply");
    if ((!focus || focus === "risk") && prior?.risk != null && risk.score != null && previous && previous.pool === pool.pool &&
        (previous.topHolderShare === null) === (pool.topHolderShare === null) &&
        (previous.mintAuthority === null) === (pool.mintAuthority === null) &&
        Math.abs(prior.risk - risk.score) >= 15) alerts.push("Risk score changed by at least 15 points");
    results.push({ pool, risk, alerts, ranking: rankPool(pool), match });
  }
  const sourceFailures = [newPools, trendingPools, ...watchResults].filter(result => result.status === "rejected").length;
  return { results, sourceFailures, discovered: candidates.length, checked: results.length, watched: watched.length };
}

export async function runMarketScout(agentId: string, manual = false) {
  const lease = `market-scout:${agentId}`;
  const token = await acquireAutomationLease(lease);
  if (!token) return { status: "busy" } as const;
  try {
    const now = new Date();
    const agent = await prisma.marketAgent.findUnique({ where: { id: agentId } });
    if (!agent || agent.paused) return { status: "paused" } as const;
    if (!manual && agent.nextRunAt > now) return { status: "waiting" } as const;
    const unfinished = await prisma.marketRun.findFirst({
      where: { agentId, OR: [{ status: "running", startedAt: { lte: new Date(now.getTime() - STALE_RUN_MS) } }, { status: "retry", retryAt: { lte: now } }] },
      orderBy: { startedAt: "asc" },
    });
    const scheduledSlot = agent.intervalMinutes
      ? `scheduled:${agent.nextRunAt.toISOString()}`
      : `daily:${agent.nextRunAt.toISOString().slice(0, 10)}`;
    const slot = unfinished?.slot ?? (manual ? `manual:${now.toISOString().slice(0, 10)}` : scheduledSlot);
    const work = unfinished ?? await prisma.marketRun.upsert({
      where: { agentId_slot: { agentId, slot } }, update: {},
      create: { agentId, slot, status: "queued" },
    });
    if (!unfinished && work.status !== "queued") {
      return { status: manual ? work.status : "already_recorded", id: work.id };
    }
    const cadence = (agent.intervalMinutes ?? agent.intervalDays * 1_440) * 60_000;
    const elapsed = Math.max(0, now.getTime() - agent.nextRunAt.getTime());
    const advance = new Date(Math.max(now.getTime(), agent.nextRunAt.getTime()) +
      (agent.intervalMinutes ? cadence - elapsed % cadence : cadence));
    // Scheduled jobs align to the Vercel window rather than drifting with each invocation.
    if (!agent.intervalMinutes) advance.setUTCHours(7, 0, 0, 0);
    if (work.attempts >= MAX_ATTEMPTS) {
      await prisma.$transaction([
        prisma.marketRun.update({ where: { id: work.id }, data: { status: "failed", errorCode: "JOB_RESTART_LIMIT", finishedAt: now, retryAt: null } }),
        prisma.marketAgent.update({ where: { id: agentId }, data: { nextRunAt: advance } }),
        ...(agent.notificationsEnabled && agent.id !== PUBLIC_SCOUT ? [prisma.scoutNotification.createMany({
          data: { wallet: agentId, eventKey: `failure:${work.id}`, kind: "scout", message: "Market Scout reached its recovery limit." },
          skipDuplicates: true,
        })] : []),
      ]);
      return { status: "failed", id: work.id };
    }
    const attempts = work.attempts + 1;
    await prisma.marketRun.update({ where: { id: work.id }, data: { status: "running", attempts, startedAt: now, finishedAt: null } });
    try {
      const report = await collect(agent);
      const finishedAt = new Date();
      const notifications = agent.notificationsEnabled && agent.id !== PUBLIC_SCOUT
        ? marketNotificationEvents(agent.id, finishedAt, report.results) : [];
      await prisma.$transaction([
        prisma.marketSnapshot.createMany({ data: report.results.map(observation => ({
          runId: work.id, network: observation.pool.network, mint: observation.pool.mint,
          observedAt: new Date(observation.pool.observedAt), evidence: observation as Prisma.InputJsonObject,
          risk: observation.risk.score, alerts: observation.alerts,
        })), skipDuplicates: true }),
        prisma.marketRun.update({ where: { id: work.id }, data: {
          status: "succeeded", finishedAt, retryAt: null, errorCode: null,
          report: { checked: report.checked, discovered: report.discovered, watched: report.watched, sourceFailures: report.sourceFailures },
        } }),
        prisma.marketAgent.update({ where: { id: agentId }, data: { lastRunAt: finishedAt, ...(manual && !unfinished ? {} : { nextRunAt: advance }) } }),
        ...(notifications.length ? [prisma.scoutNotification.createMany({ data: notifications, skipDuplicates: true })] : []),
      ]);
      return { status: "succeeded", id: work.id, checked: report.checked, sourceFailures: report.sourceFailures };
    } catch (error) {
      const retry = attempts < MAX_ATTEMPTS;
      const due = retry ? retryAt(attempts, Date.now(), Math.random(), error instanceof CoinGeckoError ? error.retryAfterMs : 0) : advance;
      await prisma.$transaction([
        prisma.marketRun.update({ where: { id: work.id }, data: {
          status: retry ? "retry" : "failed", finishedAt: new Date(), retryAt: retry ? due : null,
          errorCode: error instanceof CoinGeckoError ? `COINGECKO_${error.status}` : "MARKET_DATA_UNAVAILABLE",
        } }),
        prisma.marketAgent.update({ where: { id: agentId }, data: { nextRunAt: due } }),
        ...(!retry && agent.notificationsEnabled && agent.id !== PUBLIC_SCOUT ? [prisma.scoutNotification.createMany({
          data: { wallet: agentId, eventKey: `failure:${work.id}`, kind: "scout", message: "Market Scout could not complete the run after its retry limit." },
          skipDuplicates: true,
        })] : []),
      ]);
      return { status: retry ? "retry" : "failed", id: work.id };
    }
  } finally {
    await releaseAutomationLease(lease, token);
  }
}

export async function runMarketSchedule(trigger?: ScoutTrigger) {
  const token = await acquireAutomationLease(SCOUT_LEASE);
  if (!token) return { status: "busy", runs: [] };
  let claimed = false;
  try {
    const startedAt = new Date();
    if (trigger) {
      const inserted = await prisma.scoutTick.createMany({ data: { ...trigger, startedAt }, skipDuplicates: true });
      if (inserted.count === 0) {
        const recovered = await prisma.scoutTick.updateMany({
          where: { id: trigger.id, source: trigger.source, OR: [
            { outcome: "error" },
            { outcome: "running", startedAt: { lte: new Date(startedAt.getTime() - STALE_RUN_MS) } },
          ] },
          data: { startedAt, finishedAt: null, outcome: "running", dispatchAttempts: { increment: 1 } },
        });
        if (!recovered.count) return { status: "duplicate", runs: [] };
      }
      claimed = true;
    }
    await prisma.scoutHeartbeat.upsert({ where: { id: SCOUT_HEARTBEAT },
      create: { id: SCOUT_HEARTBEAT, startedAt }, update: { startedAt } });
    const publicScout = await ensurePublicScout();
    const where = { paused: false, nextRunAt: { lte: startedAt } };
    const publicDue = !publicScout.paused && publicScout.nextRunAt <= startedAt;
    const budget = trigger && trigger.source !== "vercel-fallback" ? tickLimit() : OWNERS_PER_TICK;
    const [privateDue, count] = await Promise.all([
      prisma.marketAgent.findMany({ where: { ...where, id: { not: PUBLIC_SCOUT } }, orderBy: [{ nextRunAt: "asc" }, { id: "asc" }],
        take: budget - Number(publicDue), select: { id: true } }),
      prisma.marketAgent.count({ where }),
    ]);
    const due = publicDue ? [{ id: PUBLIC_SCOUT }, ...privateDue] : privateDue;
    const runs: (Awaited<ReturnType<typeof runMarketScout>> | { status: "error" })[] = [];
    for (let index = 0; index < due.length && Date.now() - startedAt.getTime() < TICK_BUDGET_MS; index += 3) {
      const results = await Promise.allSettled(due.slice(index, index + 3).map(agent => runMarketScout(agent.id)));
      runs.push(...results.map(item => item.status === "fulfilled" ? item.value : { status: "error" as const }));
    }
    const finishedAt = new Date();
    const processed = runs.filter(run => !["busy", "waiting", "paused", "already_recorded"].includes(run.status));
    if (trigger) {
      const publicRun = publicDue ? runs[0] : undefined;
      await prisma.scoutTick.update({ where: { id: trigger.id }, data: {
        finishedAt, outcome: runs.length < due.length ? "time_budget" : "complete", due: count,
        processed: processed.length,
        completed: processed.filter(run => run.status === "succeeded").length,
        deferred: Math.max(0, count - processed.length),
        failed: processed.filter(run => ["error", "failed", "retry"].includes(run.status)).length,
        publicRunId: publicRun && "id" in publicRun ? publicRun.id : null, publicOutcome: publicRun?.status,
      } });
    }
    await prisma.scoutHeartbeat.update({ where: { id: SCOUT_HEARTBEAT },
      data: { completedAt: finishedAt, due: count, runs: processed.length } });
    await retainScoutHistory(startedAt, PUBLIC_SCOUT).catch(() => console.error("[market-scout] retention deferred"));
    return { status: "complete", runs };
  } catch (error) {
    if (trigger && claimed) await prisma.scoutTick.updateMany({ where: { id: trigger.id, outcome: "running" },
      data: { finishedAt: new Date(), outcome: "error" } }).catch(() => undefined);
    throw error;
  } finally {
    await releaseAutomationLease(SCOUT_LEASE, token);
  }
}
