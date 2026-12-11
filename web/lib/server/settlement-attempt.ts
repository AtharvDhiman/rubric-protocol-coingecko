import "server-only";

import { PublicKey } from "@solana/web3.js";
import type { Prisma, Task } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashVerdictHex } from "@/lib/hash";
import { acquireAutomationLease, releaseAutomationLease } from "./automation-lease";
import { fetchTask, serverConnection, verifyFinalizedVerdictReceipt } from "./program";
import { publishScoutNotifications } from "./scout-notifications";

export function recordSettlementAttempt(taskId: string, verdict: {
  approved: boolean;
  confidence: number;
  published: object;
}, transaction: { signature: string; lastValidBlockHeight: number }) {
  return prisma.settlementAttempt.create({ data: {
    ...transaction,
    taskId,
    approved: verdict.approved,
    confidence: verdict.confidence,
    published: verdict.published as Prisma.InputJsonObject,
    reasoningHash: hashVerdictHex(verdict.published),
  } });
}

export function recordFinalizedSettlement(task: Pick<Task, "id">, verdict: {
  signature: string;
  approved: boolean;
  confidence: number;
  published: Prisma.InputJsonValue;
  decidedAt?: Date;
}) {
  return prisma.$transaction(async tx => {
    const updated = await tx.task.update({ where: { id: task.id }, data: {
      state: verdict.approved ? "SETTLED" : "REFUNDED",
      verdictJson: verdict.published,
      verdictReasoningHash: hashVerdictHex(verdict.published),
      confidence: verdict.confidence,
      txSettle: verdict.signature,
      decidedAt: verdict.decidedAt ?? new Date(),
      heldReason: null,
    } });
    await tx.settlementAttempt.updateMany({ where: { signature: verdict.signature, status: "pending" }, data: {
      status: "finalized", checkedAt: new Date(),
    } });
    const participants = [...new Set([updated.creatorAddress, updated.workerAddress].filter((wallet): wallet is string => Boolean(wallet)))];
    await publishScoutNotifications(tx, participants.map(wallet => ({
      wallet, eventKey: `settlement:${verdict.signature}`, kind: "settlement", taskId: task.id,
      message: verdict.approved ? "An escrow payout finalized on Solana." : "An escrow refund finalized on Solana.",
    })));
    return updated;
  });
}

export async function reconcileSettlementAttempt(task: Pick<Task, "id" | "creatorAddress" | "onchainTaskId">) {
  const attempt = await prisma.settlementAttempt.findFirst({ where: { taskId: task.id, status: "pending" } });
  if (!attempt) return { status: "none" } as const;
  await prisma.settlementAttempt.update({ where: { signature: attempt.signature }, data: { checkedAt: new Date() } });
  const connection = serverConnection("finalized");
  // Check expiry first so the history and account reads are taken after the expiry observation.
  const height = await connection.getBlockHeight("finalized");
  const [signatureStatus, account] = await Promise.all([
    connection.getSignatureStatus(attempt.signature, { searchTransactionHistory: true }),
    fetchTask(new PublicKey(task.creatorAddress), task.onchainTaskId, "finalized"),
  ]);
  const value = signatureStatus.value;
  const terminal = account?.state === "settled" || account?.state === "refunded";
  if (account?.state === (attempt.approved ? "settled" : "refunded") &&
      value?.confirmationStatus === "finalized" && !value.err &&
      account.reasoningHashHex === attempt.reasoningHash &&
      account.approved === attempt.approved && account.confidence === attempt.confidence &&
      hashVerdictHex(attempt.published) === attempt.reasoningHash && attempt.published !== null) {
    const receipt = await verifyFinalizedVerdictReceipt(attempt.signature, account.address, {
      approved: attempt.approved, confidence: attempt.confidence, reasoningHashHex: attempt.reasoningHash,
    });
    if (receipt.status !== "verified") return { status: "pending" } as const;
    const updated = await recordFinalizedSettlement(task, { ...attempt, published: attempt.published,
      decidedAt: account.decidedAt ? new Date(account.decidedAt * 1_000) : undefined });
    return { status: "finalized", updated, signature: attempt.signature } as const;
  }
  const failed = value?.confirmationStatus === "finalized" && value.err;
  const expired = !value && height > attempt.lastValidBlockHeight;
  if ((failed || expired) && account && (terminal || account.state === "submitted")) {
    const status = terminal ? "superseded" : failed ? "failed" : "expired";
    await prisma.$transaction(async tx => {
      if (terminal) await tx.task.updateMany({ where: { id: task.id, state: { in: ["HELD", "SUBMITTED"] } },
        data: { state: account.state === "settled" ? "SETTLED" : "REFUNDED" } });
      await tx.settlementAttempt.update({ where: { signature: attempt.signature }, data: { status } });
    });
    return { status } as const;
  }
  return { status: "pending" } as const;
}

export async function reconcilePendingSettlements() {
  const pending = await prisma.settlementAttempt.findMany({
    where: { status: "pending" }, orderBy: [{ checkedAt: "asc" }, { signature: "asc" }], take: 3,
    include: { task: { select: { id: true, creatorAddress: true, onchainTaskId: true } } },
  });
  const results = await Promise.allSettled(pending.map(async ({ task }) => {
    const leaseId = `task:${task.id}`;
    const token = await acquireAutomationLease(leaseId);
    if (!token) return "busy";
    try {
      return (await reconcileSettlementAttempt(task)).status;
    } finally {
      await releaseAutomationLease(leaseId, token);
    }
  }));
  return results.filter(item => item.status === "fulfilled" && item.value === "finalized").length;
}
