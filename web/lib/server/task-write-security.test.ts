import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";

const mock = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  fetchTask: vi.fn(),
  verifyTaskReceipt: vi.fn(),
  verifyWorkerProof: vi.fn(),
}));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/db", () => ({ prisma: { task: { findUnique: mock.findUnique, updateMany: mock.updateMany } } }));
vi.mock("@/lib/server/program", () => ({ fetchTask: mock.fetchTask, verifyTaskReceipt: mock.verifyTaskReceipt }));
vi.mock("@/lib/server/worker-auth", () => ({ verifyWorkerProof: mock.verifyWorkerProof }));
import { POST as confirm } from "@/app/api/tasks/confirm/route";
import { POST as submit } from "@/app/api/tasks/[id]/submit/route";

const creator = Keypair.generate().publicKey;
const worker = Keypair.generate().publicKey;
const signature = bs58.encode(Buffer.alloc(64, 7));
const context = { params: Promise.resolve({ id: "task1" }) };
const request = (body: unknown) => new Request("https://example.com/api/tasks", { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_PROGRAM_ID", Keypair.generate().publicKey.toBase58());
  mock.findUnique.mockResolvedValue({
    state: "OPEN", id: "task1", creatorAddress: creator.toBase58(), onchainTaskId: 1n,
    deadline: new Date(Date.now() + 60_000), rubricHash: "sealed", workerAddress: worker.toBase58(),
    submissionHash: "work",
  });
  mock.verifyTaskReceipt.mockResolvedValue({ ok: true });
  mock.verifyWorkerProof.mockReturnValue({ ok: true });
  mock.fetchTask.mockResolvedValue({ state: "submitted", worker, rubricHashHex: "sealed", submissionHashHex: "work" });
  mock.updateMany.mockResolvedValue({ count: 1 });
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("does not persist an unrelated transaction as a receipt", async () => {
  mock.verifyTaskReceipt.mockResolvedValue({ ok: false, reason: "Unrelated receipt." });
  const response = await confirm(request({ id: "task1", kind: "submit", signature }));
  expect(response.status).toBe(409);
  expect(mock.fetchTask).not.toHaveBeenCalled();
  expect(mock.updateMany).not.toHaveBeenCalled();
});

it("preserves independently advanced state and the exact staged submission", async () => {
  mock.updateMany.mockResolvedValue({ count: 0 });
  const response = await confirm(request({ id: "task1", kind: "submit", signature }));
  expect(response.status).toBe(409);
  expect(mock.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: {
    id: "task1", state: { in: ["OPEN", "SUBMITTED"] }, workerAddress: worker.toBase58(), submissionHash: "work",
  } }));
});

it("requires the worker claim to succeed atomically", async () => {
  mock.updateMany.mockResolvedValue({ count: 0 });
  const response = await submit(request({ content: "Work", workerAddress: worker.toBase58() }), context);
  expect(response.status).toBe(409);
  expect(mock.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    OR: [{ workerAddress: null }, { workerAddress: worker.toBase58(), submissionHash: "work" }],
  }) }));
});

it("rejects oversized or malformed receipt requests before accessing the chain", async () => {
  expect((await confirm(request({ id: "task1", signature: "x".repeat(3000) }))).status).toBe(413);
  expect((await confirm(request({ id: "task1", kind: "else", signature }))).status).toBe(400);
  expect(mock.findUnique).not.toHaveBeenCalled();
});
