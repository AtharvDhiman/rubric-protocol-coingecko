import "server-only";
import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";
import { clockHealth, VERCEL_SCHEDULE_JITTER_MS, VERCEL_SCHEDULE_PERIOD_MS, VERCEL_SCOUT_PERIOD_MS, VERCEL_SCOUT_WINDOW_MS } from "@/lib/scout-clock";
import { SAMPLE_ROW_WHERE } from "@/lib/sample-data";
import { PUBLIC_SCOUT, SCOUT_HEARTBEAT } from "./market-orchestrator";
import { coinGeckoAppLimits, coinGeckoServiceProfile } from "./coingecko-client";

export async function readScoutDashboard(filters: { mint?: string; from?: Date; until?: Date; status?: string } = {}) {
  if (DEMO_MODE) return null;
  const range = { gte: filters.from, lt: filters.until };
  const latest = filters.mint ? null : await prisma.marketRun.findFirst({
    where: { agentId: PUBLIC_SCOUT, status: "succeeded", startedAt: range },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }], select: { id: true },
  });
  const snapshotWhere = {
    run: { agentId: PUBLIC_SCOUT, status: "succeeded" },
    ...(filters.mint ? { mint: filters.mint, observedAt: range } : { runId: latest?.id ?? "" }),
  };
  const statuses = ["succeeded", "running", "failed", "retry"];
  const tasks = { NOT: SAMPLE_ROW_WHERE, txSubmit: { not: null }, OR: [
    { state: { in: ["SETTLED" as const, "REFUNDED" as const] }, txSettle: { not: null }, verdictReasoningHash: { not: null } },
    { state: "HELD" as const, decidedAt: { not: null } },
  ] };
  const day = new Date().toISOString().slice(0, 10);
  const prefix = `endpoint:${day}:`;
  const [agent, runs, snapshots, riskEvents, verdicts, complete, failed, states, daily, monthly, tokens, recent, heartbeat, endpoints, ticks, githubTick, scheduledTick, fallbackTick, secondaryTick] = await Promise.all([
    prisma.marketAgent.findUnique({ where: { id: PUBLIC_SCOUT } }),
    prisma.marketRun.findMany({ where: {
      agentId: PUBLIC_SCOUT, startedAt: range,
      ...(statuses.includes(filters.status ?? "") ? { status: filters.status } : {}),
    }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: 20 }),
    prisma.marketSnapshot.findMany({ where: snapshotWhere, orderBy: { observedAt: "desc" }, take: 40 }),
    prisma.marketSnapshot.count({ where: { run: { agentId: PUBLIC_SCOUT }, alerts: { isEmpty: false } } }),
    prisma.task.findMany({ where: { ...tasks, decidedAt: range }, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 20,
      select: { id: true, title: true, state: true, txSettle: true, decidedAt: true, verdictReasoningHash: true } }),
    prisma.marketRun.count({ where: { agentId: PUBLIC_SCOUT, status: "succeeded" } }),
    prisma.marketRun.count({ where: { agentId: PUBLIC_SCOUT, status: "failed" } }),
    prisma.task.groupBy({ by: ["state"], where: tasks, _count: { id: true } }),
    prisma.coinGeckoUsage.findUnique({ where: { key: `day:${day}` } }),
    prisma.coinGeckoUsage.findUnique({ where: { key: `month:${day.slice(0, 7)}` } }),
    prisma.$queryRaw<{ observations: number; analyzed: number; discovered: number }[]>`
      SELECT COUNT(*)::int AS "observations",
        COUNT(DISTINCT snapshot."mint")::int AS "analyzed",
        (COUNT(DISTINCT snapshot."mint") FILTER (
          WHERE snapshot."evidence"->'pool'->>'discovery' IN ('new','trending')
        ))::int AS "discovered"
      FROM "MarketSnapshot" AS snapshot
      INNER JOIN "MarketRun" AS run ON run."id" = snapshot."runId"
      WHERE run."agentId" = ${PUBLIC_SCOUT}
    `,
    prisma.marketRun.findMany({ where: { agentId: PUBLIC_SCOUT, status: { in: ["succeeded", "failed"] } },
      orderBy: { startedAt: "desc" }, take: 30, select: { status: true } }),
    prisma.scoutHeartbeat.findUnique({ where: { id: SCOUT_HEARTBEAT } }),
    prisma.coinGeckoUsage.findMany({ where: { key: { startsWith: prefix } }, orderBy: { key: "asc" }, select: { key: true, count: true } }),
    prisma.scoutTick.findMany({ orderBy: { startedAt: "desc" }, take: 12 }),
    prisma.scoutTick.findFirst({ where: { source: "github-schedule" }, orderBy: { startedAt: "desc" } }),
    prisma.scoutTick.findFirst({ where: { source: "vercel-schedule" }, orderBy: { startedAt: "desc" } }),
    prisma.scoutTick.findFirst({ where: { source: "vercel-fallback" }, orderBy: { startedAt: "desc" } }),
    prisma.scoutTick.findFirst({ where: { source: "secondary-clock" }, orderBy: { startedAt: "desc" } }),
  ]);
  const approved = states.find(row => row.state === "SETTLED")?._count.id ?? 0;
  const rejected = states.find(row => row.state === "REFUNDED")?._count.id ?? 0;
  const held = states.find(row => row.state === "HELD")?._count.id ?? 0;
  const now = new Date();
  const github = { ...clockHealth(githubTick ?? null, now), last: githubTick };
  const vercelSchedule = clockHealth(scheduledTick ?? null, now, VERCEL_SCHEDULE_PERIOD_MS, VERCEL_SCHEDULE_JITTER_MS);
  const fallback = { ...clockHealth(fallbackTick ?? null, now, VERCEL_SCOUT_PERIOD_MS, VERCEL_SCOUT_WINDOW_MS), last: fallbackTick };
  const secondary = { ...clockHealth(secondaryTick ?? null, now), last: secondaryTick,
    configured: Boolean(process.env.SCOUT_WORKER_SECRET) };
  return { agent, runs, snapshots, riskEvents, verdicts, complete, failed, approved, rejected, held, heartbeat, ticks, github, vercelSchedule, fallback, secondary,
    tokenCounts: tokens[0] ?? { observations: 0, analyzed: 0, discovered: 0 },
    limits: coinGeckoAppLimits(), provider: coinGeckoServiceProfile(), endpoints: endpoints.map(row => ({ kind: row.key.slice(prefix.length), attempts: row.count })),
    dayCalls: daily?.count ?? 0, monthCalls: monthly?.count ?? 0,
    recentAttempts: recent.length, recentSuccesses: recent.filter(run => run.status === "succeeded").length };
}
