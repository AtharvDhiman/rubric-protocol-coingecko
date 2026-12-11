import { beforeEach, expect, it, vi } from "vitest";
import { defaultScoutSettings } from "@/lib/market-scout";

const mocks = vi.hoisted(() => ({
  acquire: vi.fn(), release: vi.fn(), agent: vi.fn(), unfinished: vi.fn(), upsert: vi.fn(),
  runUpdate: vi.fn(), agentUpdate: vi.fn(), snapshots: vi.fn(), transaction: vi.fn(), discover: vi.fn(),
  watch: vi.fn(), publicUpsert: vi.fn(), due: vi.fn(), count: vi.fn(), heartbeat: vi.fn(), cleanup: vi.fn(),
  claim: vi.fn(), tick: vi.fn(), recover: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: {
  marketAgent: { findUnique: mocks.agent, update: mocks.agentUpdate, upsert: mocks.publicUpsert, findMany: mocks.due, count: mocks.count },
  marketRun: { findFirst: mocks.unfinished, upsert: mocks.upsert, update: mocks.runUpdate },
  marketSnapshot: { createMany: mocks.snapshots }, $transaction: mocks.transaction,
  scoutHeartbeat: { upsert: mocks.heartbeat, update: mocks.heartbeat },
  scoutTick: { createMany: mocks.claim, update: mocks.tick, updateMany: mocks.recover },
} }));
vi.mock("./automation-lease", () => ({ acquireAutomationLease: mocks.acquire, releaseAutomationLease: mocks.release }));
vi.mock("./market-pools", () => ({ discoverMarketPools: mocks.discover, enrichPool: vi.fn(), observeWatchedMint: mocks.watch }));
vi.mock("./scout-retention", () => ({ retainScoutHistory: mocks.cleanup }));
import { PUBLIC_SCOUT, runMarketSchedule, runMarketScout } from "./market-orchestrator";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.acquire.mockResolvedValue("token");
  mocks.agent.mockResolvedValue({ id: "scout", watchlist: [], settings: defaultScoutSettings, paused: false, nextRunAt: new Date(0), intervalDays: 1 });
  mocks.unfinished.mockResolvedValue(null);
  mocks.upsert.mockResolvedValue({ id: "run1", slot: "slot", status: "queued", attempts: 0 });
  mocks.discover.mockResolvedValue([]);
  mocks.cleanup.mockResolvedValue(undefined);
  mocks.recover.mockResolvedValue({ count: 0 });
});

it("keeps a completed dispatch available if optional retention is unavailable", async () => {
  mocks.publicUpsert.mockResolvedValue({ id: PUBLIC_SCOUT, paused: true, nextRunAt: new Date() });
  mocks.due.mockResolvedValue([]);
  mocks.count.mockResolvedValue(0);
  mocks.cleanup.mockRejectedValueOnce(new Error("retention timeout"));
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await expect(runMarketSchedule()).resolves.toEqual({ status: "complete", runs: [] });
    expect(consoleError).toHaveBeenCalledWith("[market-scout] retention deferred");
  } finally {
    consoleError.mockRestore();
  }
});
it("prevents provider calls by another invocation that already holds the job lease", async () => {
  mocks.acquire.mockResolvedValueOnce(null);
  expect(await runMarketScout("scout")).toEqual({ status: "busy" });
  expect(mocks.discover).not.toHaveBeenCalled();
});
it("prevents duplicate completed slots", async () => {
  mocks.upsert.mockResolvedValueOnce({ id: "existing", status: "succeeded" });
  expect(await runMarketScout("scout")).toEqual({ status: "already_recorded", id: "existing" });
  expect(mocks.discover).not.toHaveBeenCalled();
});
it("reclaims a stale running row after an invocation terminates", async () => {
  mocks.unfinished.mockResolvedValueOnce({ id: "orphaned", slot: "scheduled", status: "running", attempts: 1 });
  expect(await runMarketScout("scout")).toMatchObject({ status: "succeeded", id: "orphaned" });
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(mocks.runUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "orphaned" }, data: expect.objectContaining({ attempts: 2, status: "running" }) }));
  expect(mocks.release).toHaveBeenCalledExactlyOnceWith("market-scout:scout", "token");
});
it("stores retry state when both market data sources fail", async () => {
  mocks.discover.mockRejectedValue(new Error("provider offline"));
  expect(await runMarketScout("scout")).toEqual({ status: "retry", id: "run1" });
  expect(mocks.runUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
    status: "retry", retryAt: expect.any(Date), errorCode: "MARKET_DATA_UNAVAILABLE",
  }) }));
  expect(mocks.snapshots).not.toHaveBeenCalled();
});

it("retries when discovery replies but every configured watched mint failed", async () => {
  mocks.agent.mockResolvedValueOnce({ id: "scout", watchlist: ["watched"], settings: defaultScoutSettings,
    paused: false, nextRunAt: new Date(0), intervalDays: 1 });
  mocks.watch.mockRejectedValueOnce(new Error("Watched market unavailable"));
  expect(await runMarketScout("scout")).toEqual({ status: "retry", id: "run1" });
  expect(mocks.snapshots).not.toHaveBeenCalled();
});

it("reports incomplete discovery when one feed is unavailable", async () => {
  mocks.discover.mockRejectedValueOnce(new Error("New pools unavailable"));
  expect(await runMarketScout("scout")).toMatchObject({ status: "succeeded", sourceFailures: 1 });
  expect(mocks.runUpdate).toHaveBeenLastCalledWith(expect.objectContaining({
    data: expect.objectContaining({ report: expect.objectContaining({ sourceFailures: 1 }) }),
  }));
});

it("reserves a bounded slot for due public discovery even with a private backlog", async () => {
  mocks.publicUpsert.mockResolvedValue({ paused: false, nextRunAt: new Date(0) });
  mocks.due.mockResolvedValue([{ id: "first" }, { id: "second" }]);
  mocks.count.mockResolvedValue(8);
  await runMarketSchedule();
  expect(mocks.due).toHaveBeenCalledWith(expect.objectContaining({ take: 2, where: expect.objectContaining({
    id: { not: PUBLIC_SCOUT },
  }) }));
  expect(mocks.agent.mock.calls.map(([query]) => query.where.id)).toEqual([PUBLIC_SCOUT, "first", "second"]);
  expect(mocks.heartbeat).toHaveBeenLastCalledWith(expect.objectContaining({
    data: expect.objectContaining({ due: 8, runs: 3 }),
  }));
});

it("does not repeat a completed GitHub dispatch when the same run returns", async () => {
  mocks.claim.mockResolvedValue({ count: 0 });
  await expect(runMarketSchedule({ id: "123", source: "github-schedule" })).resolves.toMatchObject({ status: "duplicate" });
  expect(mocks.discover).not.toHaveBeenCalled();
});

it("records public job provenance and expands scheduled capacity to six slots", async () => {
  mocks.claim.mockResolvedValue({ count: 1 });
  mocks.publicUpsert.mockResolvedValue({ paused: false, nextRunAt: new Date(0) });
  mocks.due.mockResolvedValue([]);
  mocks.count.mockResolvedValue(1);
  await runMarketSchedule({ id: "123", source: "github-schedule" });
  expect(mocks.due).toHaveBeenCalledWith(expect.objectContaining({ take: 5 }));
  expect(mocks.tick).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "123" }, data: expect.objectContaining({ outcome: "complete", processed: 1, publicRunId: "run1" }),
  }));
});

it("recovers only an interrupted dispatch and keeps locked work in the backlog", async () => {
  mocks.claim.mockResolvedValue({ count: 0 });
  mocks.recover.mockResolvedValue({ count: 1 });
  mocks.publicUpsert.mockResolvedValue({ paused: false, nextRunAt: new Date(0) });
  mocks.due.mockResolvedValue([{ id: "private" }]);
  mocks.count.mockResolvedValue(4);
  mocks.acquire.mockResolvedValueOnce("dispatch").mockResolvedValueOnce(null).mockResolvedValueOnce("private");
  await runMarketSchedule({ id: "123", source: "github-schedule" });
  expect(mocks.recover).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "123", source: "github-schedule", OR: [
      { outcome: "error" }, { outcome: "running", startedAt: { lte: expect.any(Date) } },
    ] },
    data: expect.objectContaining({ dispatchAttempts: { increment: 1 } }),
  }));
  expect(mocks.tick).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ due: 4, processed: 1, completed: 1, deferred: 3, publicRunId: null }),
  }));
});

it("leaves expired watchlists untouched before contacting providers", async () => {
  mocks.agent.mockResolvedValueOnce({ paused: false, expiresAt: new Date(0) });
  await expect(runMarketScout("scout", true)).resolves.toEqual({ status: "expired" });
  expect(mocks.discover).not.toHaveBeenCalled();
});
