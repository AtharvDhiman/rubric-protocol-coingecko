import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("./settlement-attempt", () => ({ reconcilePendingSettlements: vi.fn().mockResolvedValue(0) }));

const mocks = vi.hoisted(() => ({
  acquire: vi.fn(),
  release: vi.fn(),
  health: vi.fn(),
  count: vi.fn(),
  findFirst: vi.fn(),
  upsert: vi.fn(),
  verify: vi.fn(),
}));

vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/db", () => ({
  prisma: {
    task: { count: mocks.count, findFirst: mocks.findFirst },
    automationMonitor: { upsert: mocks.upsert },
  },
}));
vi.mock("./automation-lease", () => ({ acquireAutomationLease: mocks.acquire, releaseAutomationLease: mocks.release }));
vi.mock("./verifier-health", () => ({ getVerifierHealth: mocks.health }));
vi.mock("./verify-task", () => ({ verifyTask: mocks.verify }));

import { GET } from "@/app/api/cron/monitor/route";

const call = (authorization = "Bearer test-schedule-key") =>
  GET(new Request("https://rubric.example/api/cron/monitor", { headers: { authorization } }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("CRON_SECRET", "test-schedule-key");
  mocks.acquire.mockResolvedValue("test-lease-token");
  mocks.health.mockResolvedValue({ ok: true, canSettle: true, level: "ok" });
  mocks.count.mockResolvedValue(2);
  mocks.findFirst.mockResolvedValue({ id: "market-task" });
  mocks.upsert.mockImplementation(async ({ update }) => update);
  mocks.verify.mockResolvedValue(Response.json({ signature: "test-devnet-signature" }));
});

afterEach(() => vi.unstubAllEnvs());

it("allows only the configured scheduler before reading or changing state", async () => {
  expect((await call("")).status).toBe(401);
  expect((await call("Bearer wrong")).status).toBe(401);
  expect(mocks.acquire).not.toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
});

it("avoids concurrent scheduler runs", async () => {
  mocks.acquire.mockResolvedValue(null);
  expect(await (await call()).json()).toEqual({ status: "already_running" });
  expect(mocks.health).not.toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
});

it("retries one eligible submission, saves the summary, and releases the lease", async () => {
  const response = await call();
  expect(await response.json()).toMatchObject({ outcome: "settled", eligible: 2, attempted: 1, canSettle: true });
  expect(mocks.count.mock.calls[0][0].where.OR).toEqual(expect.arrayContaining([
    expect.objectContaining({ state: "HELD", heldReason: { startsWith: "[operational] " } }),
  ]));
  expect(mocks.verify).toHaveBeenCalledExactlyOnceWith("market-task", { background: true });
  expect(mocks.release).toHaveBeenCalledExactlyOnceWith("verification-monitor", "test-lease-token");
});

it("records a verifier outage and leaves the retry queue intact", async () => {
  mocks.health.mockResolvedValue({ ok: false, canSettle: false, level: "empty" });
  expect(await (await call()).json()).toMatchObject({ outcome: "verifier_unavailable", attempted: 0, verifierLevel: "empty" });
  expect(mocks.findFirst).not.toHaveBeenCalled();
  expect(mocks.verify).not.toHaveBeenCalled();
});
