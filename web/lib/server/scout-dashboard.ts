import "server-only";
import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";
import { SAMPLE_ROW_WHERE } from "@/lib/sample-data";
import { PUBLIC_SCOUT } from "./market-orchestrator";

export async function readScoutDashboard(filters: { mint?: string; from?: Date; status?: string } = {}) {
  if (DEMO_MODE) return null;
  const snapshotWhere = {
    run: { agentId: PUBLIC_SCOUT, status: "succeeded" },
    ...(filters.mint ? { mint: filters.mint } : {}),
    ...(filters.from ? { observedAt: { gte: filters.from } } : {}),
  };
  const statuses = ["succeeded", "running", "failed", "retry"];
  const tasks = { NOT: SAMPLE_ROW_WHERE, txSubmit: { not: null }, OR: [
    { state: "SETTLED" as const, txSettle: { not: null } },
    { state: "REFUNDED" as const, txSettle: { not: null } },
    { state: "HELD" as const, verdictReasoningHash: { not: null } },
  ] };
  const [agent, runs, snapshots, riskEvents, verdicts, analyzed, complete, failed, states, daily, monthly, discovered, recent] = await Promise.all([
    prisma.marketAgent.findUnique({ where: { id: PUBLIC_SCOUT } }),
    prisma.marketRun.findMany({ where: {
      agentId: PUBLIC_SCOUT, ...(filters.from ? { startedAt: { gte: filters.from } } : {}),
      ...(statuses.includes(filters.status ?? "") ? { status: filters.status } : {}),
    }, orderBy: { startedAt: "desc" }, take: 20 }),
    prisma.marketSnapshot.findMany({ where: snapshotWhere, orderBy: { observedAt: "desc" }, take: 40 }),
    prisma.marketSnapshot.count({ where: { ...snapshotWhere, alerts: { isEmpty: false } } }),
    prisma.task.findMany({ where: tasks, orderBy: { decidedAt: "desc" }, take: 20,
      select: { id: true, title: true, state: true, txSettle: true, decidedAt: true, verdictReasoningHash: true } }),
    prisma.marketSnapshot.count({ where: { run: { agentId: PUBLIC_SCOUT } } }),
    prisma.marketRun.count({ where: { agentId: PUBLIC_SCOUT, status: "succeeded" } }),
    prisma.marketRun.count({ where: { agentId: PUBLIC_SCOUT, status: "failed" } }),
    prisma.task.groupBy({ by: ["state"], where: tasks, _count: { id: true } }),
    prisma.coinGeckoUsage.findUnique({ where: { key: `day:${new Date().toISOString().slice(0, 10)}` } }),
    prisma.coinGeckoUsage.findUnique({ where: { key: `month:${new Date().toISOString().slice(0, 7)}` } }),
    prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(DISTINCT snapshot."mint")::int AS "count"
      FROM "MarketSnapshot" AS snapshot
      INNER JOIN "MarketRun" AS run ON run."id" = snapshot."runId"
      WHERE run."agentId" = ${PUBLIC_SCOUT} AND snapshot."evidence"->'pool'->>'discovery' IN ('new','trending')
    `,
    prisma.marketRun.findMany({ where: { agentId: PUBLIC_SCOUT, status: { in: ["succeeded", "retry", "failed"] } },
      orderBy: { startedAt: "desc" }, take: 30, select: { status: true } }),
  ]);
  return { agent, runs, snapshots, riskEvents, verdicts, analyzed, complete, failed, states,
    dayCalls: daily?.count ?? 0, monthCalls: monthly?.count ?? 0, discovered: discovered[0]?.count ?? 0,
    recentAttempts: recent.length, recentSuccesses: recent.filter(run => run.status === "succeeded").length };
}
