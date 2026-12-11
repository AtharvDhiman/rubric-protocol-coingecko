import { beforeEach, expect, it, vi } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { hashVerdictHex } from "@/lib/hash";

const mocks = vi.hoisted(() => ({
  task: vi.fn(), attempt: vi.fn(), chain: vi.fn(), receipt: vi.fn(), budget: vi.fn(),
}));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/db", () => ({
  prisma: { task: { findUnique: mocks.task }, settlementAttempt: { findUnique: mocks.attempt } },
}));
vi.mock("./program", () => ({ fetchTask: mocks.chain, verifyFinalizedVerdictReceipt: mocks.receipt }));
vi.mock("./task-request-budget", () => ({ checkTaskRequestBudget: mocks.budget }));

import { GET } from "@/app/api/tasks/[id]/evidence/route";

const id = "task-1";
const evidence = { summary: "confirmed work" };
const reasoningHashHex = hashVerdictHex(evidence);
const address = PublicKey.default;
const get = () => GET(new Request("http://localhost/api/tasks/task-1/evidence"), { params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.task.mockResolvedValue({
    id, creatorAddress: address.toBase58(), onchainTaskId: 42n, txSettle: "receipt",
    verdictJson: evidence, verdictReasoningHash: reasoningHashHex, clauses: [], humanReviewHolds: [],
  });
  mocks.chain.mockResolvedValue({ address, state: "settled", approved: true, confidence: 97, reasoningHashHex });
  mocks.attempt.mockResolvedValue({ taskId: id, status: "finalized", lastValidBlockHeight: 100 });
});

it("publishes a matched receipt only after the exact finalized verdict is verified", async () => {
  mocks.receipt.mockResolvedValue({ status: "verified", slot: 101 });
  expect(await (await get()).json()).toMatchObject({
    signature: "receipt", receipt: { status: "verified", slot: 101 }, status: "matched",
  });
  expect(mocks.receipt).toHaveBeenCalledWith("receipt", address, { approved: true, confidence: 97, reasoningHashHex });
});

it.each(["mismatch", "unavailable"])("withholds transaction proof when verification is %s", async receiptStatus => {
  mocks.receipt.mockResolvedValue({ status: receiptStatus });
  expect(await (await get()).json()).toMatchObject({
    signature: null, settlementAttempt: null, receipt: { status: receiptStatus },
    status: receiptStatus === "mismatch" ? "mismatch" : "unverified",
  });
});

it("surfaces a disagreement between the stored and recomputed digest", async () => {
  const task = await mocks.task();
  mocks.task.mockResolvedValue({ ...task, verdictReasoningHash: "historic-digest" });
  expect(await (await get()).json()).toMatchObject({ signature: null, status: "mismatch" });
  expect(mocks.receipt).not.toHaveBeenCalled();
});

it("enforces the request budget before hitting the record store or RPC", async () => {
  mocks.budget.mockResolvedValue(new Response(null, { status: 429 }));
  expect((await get()).status).toBe(429);
  expect(mocks.task).not.toHaveBeenCalled();
  expect(mocks.chain).not.toHaveBeenCalled();
});
