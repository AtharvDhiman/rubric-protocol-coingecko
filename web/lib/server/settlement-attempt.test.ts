import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { hashVerdictHex } from "@/lib/hash";

const mocks = vi.hoisted(() => ({
  find: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(),
  taskUpdate: vi.fn(), taskUpdateMany: vi.fn(), account: vi.fn(), height: vi.fn(), signature: vi.fn(),
  acquire: vi.fn(), release: vi.fn(), receipt: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  prisma: {
    settlementAttempt: { findFirst: mocks.find, findMany: mocks.findMany, create: mocks.create, update: mocks.update },
    $transaction: (fn: (tx: unknown) => unknown) => fn({
      task: { update: mocks.taskUpdate, updateMany: mocks.taskUpdateMany },
      settlementAttempt: { update: mocks.update, updateMany: mocks.updateMany },
    }),
  },
}));
vi.mock("./program", () => ({
  fetchTask: mocks.account,
  verifyFinalizedVerdictReceipt: mocks.receipt,
  serverConnection: () => ({ getBlockHeight: mocks.height, getSignatureStatus: mocks.signature }),
}));
vi.mock("./automation-lease", () => ({ acquireAutomationLease: mocks.acquire, releaseAutomationLease: mocks.release }));

import { reconcilePendingSettlements, reconcileSettlementAttempt, recordSettlementAttempt } from "./settlement-attempt";

const task = { id: "task", creatorAddress: PublicKey.default.toBase58(), onchainTaskId: 42n };
const verdict = { approved: true, confidence: 95, published: { checks: ["sealed evidence"] } };
const hash = hashVerdictHex(verdict.published);
const attempt = { signature: "proof", lastValidBlockHeight: 250 };

describe("settlement recovery", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.find.mockResolvedValue({ ...attempt, ...verdict, reasoningHash: hash });
    mocks.account.mockResolvedValue({ state: "submitted" });
    mocks.height.mockResolvedValue(250);
    mocks.signature.mockResolvedValue({ value: null });
    mocks.taskUpdate.mockResolvedValue({ state: "SETTLED" });
    mocks.receipt.mockResolvedValue({ status: "verified", slot: 100 });
  });

  it("stores the proposed verdict and exact signature before an attempt can be sent", async () => {
    await recordSettlementAttempt(task.id, verdict, attempt);
    expect(mocks.create).toHaveBeenCalledWith({ data: { ...attempt, ...verdict, taskId: task.id, reasoningHash: hash } });
  });

  it("recovers finalized evidence and uses the on-chain decision time", async () => {
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: null } });
    mocks.account.mockResolvedValue({ state: "settled", reasoningHashHex: hash, approved: true, confidence: 95, decidedAt: 123 });
    expect(await reconcileSettlementAttempt(task)).toMatchObject({ status: "finalized", signature: attempt.signature });
    expect(mocks.taskUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      state: "SETTLED", verdictJson: verdict.published, verdictReasoningHash: hash,
      txSettle: attempt.signature, decidedAt: new Date(123_000),
    }) }));
  });

  it("waits for independent transaction evidence before finalizing a recovered receipt", async () => {
    const address = PublicKey.default;
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: null } });
    mocks.account.mockResolvedValue({ address, state: "settled", reasoningHashHex: hash, approved: true, confidence: 95 });
    mocks.receipt.mockResolvedValue({ status: "unavailable" });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    expect(mocks.receipt).toHaveBeenCalledWith(attempt.signature, address, {
      approved: true, confidence: 95, reasoningHashHex: hash,
    });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("keeps unresolved and confirmed-only sends pending", async () => {
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    mocks.height.mockResolvedValue(300);
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "confirmed", err: null } });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("requires an expired signature and readable finalized task before permitting a retry", async () => {
    mocks.height.mockResolvedValue(251);
    mocks.account.mockResolvedValueOnce(null);
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "expired" });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("keeps a finalized hash mismatch from attributing unrelated evidence to a receipt", async () => {
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: null } });
    mocks.account.mockResolvedValue({ state: "settled", reasoningHashHex: "different", approved: true, confidence: 95 });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("keeps an inconsistent terminal outcome from publishing a receipt", async () => {
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: null } });
    mocks.account.mockResolvedValue({ state: "refunded", reasoningHashHex: hash, approved: true, confidence: 95 });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "pending" });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("permits another attempt after a finalized failed transaction with an unchanged task", async () => {
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: { InstructionError: [0, "Custom"] } } });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "failed" });
    expect(mocks.update).toHaveBeenLastCalledWith({ where: { signature: "proof" }, data: { status: "failed" } });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });

  it("reconciles other attempts when a task is leased or an RPC read fails", async () => {
    mocks.findMany.mockResolvedValue(["busy", "rpc-failure", "finalized"].map(id => ({ task: { ...task, id } })));
    mocks.acquire.mockImplementation(async (id: string) => id === "task:busy" ? null : id);
    mocks.find.mockImplementation(async ({ where }) => {
      if (where.taskId === "rpc-failure") throw new Error("Unavailable");
      return { ...attempt, ...verdict, reasoningHash: hash };
    });
    mocks.signature.mockResolvedValue({ value: { confirmationStatus: "finalized", err: null } });
    mocks.account.mockResolvedValue({ state: "settled", reasoningHashHex: hash, approved: true, confidence: 95 });

    expect(await reconcilePendingSettlements()).toBe(1);
    expect(mocks.release).toHaveBeenCalledTimes(2);
    expect(mocks.release).toHaveBeenCalledWith("task:rpc-failure", "task:rpc-failure");
    expect(mocks.release).toHaveBeenCalledWith("task:finalized", "task:finalized");
    expect(mocks.taskUpdate).toHaveBeenCalledTimes(1);
  });

  it("does not overwrite an existing receipt when a different transaction wins", async () => {
    mocks.height.mockResolvedValue(251);
    mocks.account.mockResolvedValue({ state: "refunded", reasoningHashHex: "different" });
    expect(await reconcileSettlementAttempt(task)).toEqual({ status: "superseded" });
    expect(mocks.taskUpdateMany).toHaveBeenCalledWith({ where: { id: task.id, state: { in: ["HELD", "SUBMITTED"] } }, data: { state: "REFUNDED" } });
    expect(mocks.taskUpdate).not.toHaveBeenCalled();
  });
});
