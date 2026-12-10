import { beforeEach, expect, it, vi } from "vitest";
import { defaultScoutSettings } from "@/lib/market-scout";

const mocks = vi.hoisted(() => ({
  acquire: vi.fn(), release: vi.fn(), agent: vi.fn(), unfinished: vi.fn(), upsert: vi.fn(),
  runUpdate: vi.fn(), agentUpdate: vi.fn(), snapshots: vi.fn(), transaction: vi.fn(), discover: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: {
  marketAgent: { findUnique: mocks.agent, update: mocks.agentUpdate },
  marketRun: { findFirst: mocks.unfinished, upsert: mocks.upsert, update: mocks.runUpdate },
  marketSnapshot: { createMany: mocks.snapshots }, $transaction: mocks.transaction,
} }));
vi.mock("./automation-lease", () => ({ acquireAutomationLease: mocks.acquire, releaseAutomationLease: mocks.release }));
vi.mock("./market-pools", () => ({ discoverMarketPools: mocks.discover, enrichPool: vi.fn(), observeWatchedMint: vi.fn() }));
import { runMarketScout } from "./market-orchestrator";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.acquire.mockResolvedValue("token");
  mocks.agent.mockResolvedValue({ id: "scout", watchlist: [], settings: defaultScoutSettings, paused: false, nextRunAt: new Date(0), intervalDays: 1 });
  mocks.unfinished.mockResolvedValue(null);
  mocks.upsert.mockResolvedValue({ id: "run1", slot: "slot", status: "queued", attempts: 0 });
  mocks.discover.mockResolvedValue([]);
});
it("prevents provider calls by another invocation that already holds the job lease", async () => {
  mocks.acquire.mockResolvedValueOnce(null);
  expect(await runMarketScout("scout")).toEqual({ status: "busy" });
  expect(mocks.discover).not.toHaveBeenCalled();
});
it("prevents duplicate completed slots", async () => {
  mocks.upsert.mockResolvedValueOnce({ id: "existing", status: "succeeded" });
  expect(await runMarketScout("scout")).toEqual({ status: "succeeded", id: "existing" });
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
