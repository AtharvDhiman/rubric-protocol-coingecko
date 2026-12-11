import { randomUUID } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { beforeEach, expect, it, vi } from "vitest";
import { scoutCommandMessage, type ScoutCommand } from "@/lib/scout-command";
import { defaultScoutSettings } from "@/lib/market-scout";

const mocks = vi.hoisted(() => ({ createMany: vi.fn(), upsert: vi.fn(), run: vi.fn(), updateMany: vi.fn(), archive: vi.fn(), agent: vi.fn(), notifications: vi.fn(), lease: vi.fn(), release: vi.fn() }));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/db", () => ({ prisma: {
  marketCommand: { createMany: mocks.createMany }, marketAgent: { upsert: mocks.upsert, findUnique: mocks.agent, updateMany: mocks.archive },
  scoutNotification: { updateMany: mocks.updateMany, findMany: mocks.notifications },
} }));
vi.mock("./market-orchestrator", () => ({ ensurePublicScout: vi.fn(), PUBLIC_SCOUT: "public-scout", runMarketScout: mocks.run }));
vi.mock("./automation-lease", () => ({ acquireAutomationLease: mocks.lease, releaseAutomationLease: mocks.release }));
import { POST } from "@/app/api/scout/command/route";

const origin = "https://rubric.example";
const key = Keypair.generate();
const wallet = key.publicKey.toBase58();
const build = (command: ScoutCommand, over = {}) => {
  const nonce = randomUUID();
  const issuedAt = new Date().toISOString();
  const signature = bs58.encode(ed25519.sign(scoutCommandMessage(wallet, nonce, issuedAt, origin, command), key.secretKey.slice(0, 32)));
  return { wallet, nonce, issuedAt, command, signature, ...over };
};
const call = (body: object, requestOrigin = origin) => POST(new Request(`${origin}/api/scout/command`, {
  method: "POST", headers: { origin: requestOrigin, "content-type": "application/json" }, body: JSON.stringify(body),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.createMany.mockResolvedValue({ count: 1 });
  mocks.run.mockResolvedValue({ status: "succeeded" });
  mocks.lease.mockResolvedValue("local-test-lease");
  mocks.archive.mockResolvedValue({ count: 1 });
  mocks.upsert.mockResolvedValue({ id: wallet, expiresAt: null });
  mocks.agent.mockResolvedValue(null);
  mocks.notifications.mockResolvedValue([]);
  mocks.updateMany.mockResolvedValue({ count: 1 });
});
it("rejects cross-origin, stale and tampered commands before writing", async () => {
  expect((await call(build({ action: "run" }), "https://other.example")).status).toBe(403);
  expect((await call(build({ action: "run" }, { issuedAt: "2020-01-01T00:00:00.000Z" }))).status).toBe(401);
  expect((await call(build({ action: "run" }, { command: { action: "read" } }))).status).toBe(401);
  expect(mocks.createMany).not.toHaveBeenCalled();
});
it("rejects unauthorized shared runs and any attempt to submit a settlement action", async () => {
  expect((await call(build({ action: "run_public" }))).status).toBe(403);
  expect((await call(build({ action: "run" }, { command: { action: "settle" } }))).status).toBe(400);
  expect(mocks.run).not.toHaveBeenCalled();
});
it("accepts a signed run for the same wallet and rejects its nonce replay", async () => {
  const request = build({ action: "run" });
  expect((await call(request)).status).toBe(200);
  mocks.createMany.mockResolvedValueOnce({ count: 0 });
  expect((await call(request)).status).toBe(409);
  expect(mocks.run).toHaveBeenCalledExactlyOnceWith(wallet, true);
});

it("queries private watchlists and inboxes for the signer only", async () => {
  const differentWallet = Keypair.generate().publicKey.toBase58();
  const signedRead = build({ action: "read" });
  expect((await call({ ...signedRead, wallet: differentWallet })).status).toBe(401);
  expect(mocks.agent).not.toHaveBeenCalled();
  expect(mocks.notifications).not.toHaveBeenCalled();

  expect((await call(signedRead)).status).toBe(200);
  expect(mocks.agent).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { id: wallet } }));
  expect(mocks.notifications).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ where: { wallet } }));
});

it("acknowledges an inbox item only for the wallet authenticated by the signature", async () => {
  const notificationId = "c12345678901234567890";
  expect((await call(build({ action: "acknowledge", notificationId }))).status).toBe(200);
  expect(mocks.updateMany).toHaveBeenCalledWith({
    where: { id: notificationId, wallet, readAt: null }, data: { readAt: expect.any(Date) },
  });
  mocks.updateMany.mockResolvedValueOnce({ count: 0 });
  expect((await call(build({ action: "acknowledge", notificationId }))).status).toBe(404);
});

it("archives the authorized wallet configuration while retaining ledger history", async () => {
  expect((await call(build({ action: "archive" }))).status).toBe(200);
  expect(mocks.archive).toHaveBeenCalledWith({
    where: { id: wallet, archivedAt: null },
    data: expect.objectContaining({ paused: true, watchlist: [], archivedAt: expect.any(Date) }),
  });
  expect(mocks.release).toHaveBeenCalledWith("market-scout:" + wallet, "local-test-lease");
});

it("rejects already-expired configurations and releases protection after saving a valid rule", async () => {
  const config = { watchlist: [wallet], intervalDays: 1, intervalMinutes: 60, paused: false,
    settings: { ...defaultScoutSettings, monitoringFocus: "price" as const } };
  expect((await call(build({ action: "configure", config: { ...config, expiresAt: "2020-01-01T00:00:00Z" } }))).status).toBe(400);
  expect(mocks.upsert).not.toHaveBeenCalled();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
  expect((await call(build({ action: "configure", config: { ...config, expiresAt } }))).status).toBe(200);
  expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: wallet }, create: expect.objectContaining({ expiresAt: new Date(expiresAt) }),
  }));
});

it("defers changes while a run owns the same watchlist lease", async () => {
  mocks.lease.mockResolvedValueOnce(null);
  expect((await call(build({ action: "archive" }))).status).toBe(409);
  expect(mocks.archive).not.toHaveBeenCalled();
});
