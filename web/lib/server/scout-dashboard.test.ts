import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_ROW_WHERE } from "@/lib/sample-data";
import { readScoutDashboard } from "./scout-dashboard";

const db = vi.hoisted(() => ({
  marketAgent: { findUnique: vi.fn() },
  marketRun: { findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  marketSnapshot: { findMany: vi.fn(), count: vi.fn() },
  task: { findMany: vi.fn(), groupBy: vi.fn() },
  scoutHeartbeat: { findUnique: vi.fn() },
  scoutTick: { findMany: vi.fn(), findFirst: vi.fn() },
  coinGeckoUsage: { findUnique: vi.fn(), findMany: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("./market-orchestrator", () => ({ PUBLIC_SCOUT: "public", SCOUT_HEARTBEAT: "scheduler" }));
vi.mock("./coingecko-client", () => ({ coinGeckoAppLimits: () => ({ daily: 400, monthly: 6000 }), coinGeckoServiceProfile: () => ({ demo: false }) }));

describe("public Scout dashboard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.marketRun.findFirst.mockResolvedValue({ id: "completed" });
    db.marketRun.findMany.mockResolvedValue([]);
    db.task.groupBy.mockResolvedValue([]);
    db.coinGeckoUsage.findMany.mockResolvedValue([]);
    db.scoutTick.findMany.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([]);
  });

  it("keeps the completed leaderboard independent from the run-status filter and scopes the verdict timeline by date", async () => {
    const from = new Date("2026-12-01");
    const until = new Date("2026-12-11");
    const range = { gte: from, lt: until };

    await readScoutDashboard({ from, until, status: "failed" });

    expect(db.marketRun.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { agentId: "public", startedAt: range, status: "succeeded" },
    }));
    expect(db.marketRun.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { agentId: "public", startedAt: range, status: "failed" },
    }));
    expect(db.marketSnapshot.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { run: { agentId: "public", status: "succeeded" }, runId: "completed" },
    }));
    expect(db.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ decidedAt: range, NOT: SAMPLE_ROW_WHERE }),
    }));
    expect(db.task.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.not.objectContaining({ decidedAt: range }),
    }));
  });

  it("reports all verdict counts from qualifying records, including outcomes with zero rows", async () => {
    db.task.groupBy.mockResolvedValue([{ state: "SETTLED", _count: { id: 4 } }, { state: "HELD", _count: { id: 2 } }]);
    db.$queryRaw.mockResolvedValue([{ observations: 34, analyzed: 17, discovered: 16 }]);
    const data = await readScoutDashboard();

    expect(data).toMatchObject({ approved: 4, rejected: 0, held: 2, tokenCounts: { observations: 34, analyzed: 17, discovered: 16 } });
    expect(db.task.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        NOT: SAMPLE_ROW_WHERE,
        txSubmit: { not: null },
        OR: [
          { state: { in: ["SETTLED", "REFUNDED"] }, txSettle: { not: null }, verdictReasoningHash: { not: null } },
          { state: "HELD", decidedAt: { not: null } },
        ],
      },
    }));
  });
});
