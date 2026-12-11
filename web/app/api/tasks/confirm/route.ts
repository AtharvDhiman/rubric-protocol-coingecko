/**
 * POST /api/tasks/confirm
 *
 * The client posts a transaction signature. The server verifies it against the
 * chain and only then advances the database row.
 *
 * This route exists because the UI must never show a state it has not verified.
 * A wallet returning a signature means the transaction was *sent*, not that it
 * landed, and not that it did what we think. So we re-read the Task account and
 * check that the rubric hash on-chain is byte-identical to the one we stored.
 * If a client ever seals different clauses than it drafted, this is where it is
 * caught - and the row is quarantined rather than published.
 */

import { NextResponse } from "next/server";
import { DEMO_MODE, DEMO_WRITE_MESSAGE } from "@/lib/demo";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import { prisma } from "@/lib/db";
import { fetchTask, verifyTaskReceipt } from "@/lib/server/program";
import { taskPda } from "@/lib/solana";
import { readBoundedJson } from "@/lib/server/bounded-json";
import { checkTaskRequestBudget } from "@/lib/server/task-request-budget";

export const runtime = "nodejs";

const receiptInstructions = { create: "create_task", submit: "submit_work", reclaim: "reclaim_expired" } as const;
const conflict = () => NextResponse.json({ error: "Task state changed. Refresh and check the latest status." }, { status: 409 });

export async function POST(request: Request) {
  // No database, so there is nothing to write to. Say so plainly rather than
  // failing with a connection error, or worse, appearing to succeed.
  if (DEMO_MODE) {
    return NextResponse.json({ error: DEMO_WRITE_MESSAGE }, { status: 503 });
  }

  const body = await readBoundedJson(request, 2048);
  if (!body.ok) return NextResponse.json({ error: "Could not read the receipt request." }, { status: body.status });
  const { id, signature, kind } = (body.value ?? {}) as Record<string, unknown>;
  if (typeof id !== "string" || !id || id.length > 40 || typeof signature !== "string" ||
      !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) || bs58.decode(signature).length !== 64) {
    return NextResponse.json(
      { error: "id and signature are required." },
      { status: 400 }
    );
  }
  if (kind !== undefined && kind !== "create" && kind !== "submit" && kind !== "reclaim") {
    return NextResponse.json({ error: "Unknown receipt type." }, { status: 400 });
  }
  const step = kind ?? "create";

  const limited = await checkTaskRequestBudget(request, "confirm");
  if (limited) return limited;

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task) {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }

  let onChain;
  try {
    const creator = new PublicKey(task.creatorAddress);
    const receipt = await verifyTaskReceipt(signature, taskPda(creator, task.onchainTaskId), receiptInstructions[step]);
    if (!receipt.ok) return NextResponse.json({ error: receipt.reason }, { status: 409 });
    onChain = await fetchTask(creator, task.onchainTaskId);
  } catch (error) {
    console.error("[confirm] chain read failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json(
      { error: "Could not read the task from the chain. Try again shortly." },
      { status: 503 }
    );
  }

  if (!onChain) {
    return NextResponse.json(
      { error: "No task account exists at the expected address yet." },
      { status: 409 }
    );
  }

  // 3. THE CHECK THAT MATTERS. The clauses we hold must be the clauses that
  //    were sealed. If they differ, this row cannot be judged against that
  //    task, and publishing it would be advertising criteria that are not
  //    binding. Refuse, loudly, and leave the row PENDING.
  if (onChain.rubricHashHex !== task.rubricHash) {
    console.error(
      `[confirm] rubric hash mismatch for task ${task.id}: ` +
        `db=${task.rubricHash} chain=${onChain.rubricHashHex}`
    );
    return NextResponse.json(
      {
        error:
          "The clauses sealed on-chain do not match the clauses on record. " +
          "This task has not been published. Nothing was lost - the escrow is " +
          "still recoverable by its poster after the deadline.",
      },
      { status: 409 }
    );
  }

  if (step === "create") {
    if (onChain.state !== "open") {
      return NextResponse.json(
        { error: `Task is ${onChain.state} on-chain, not open.` },
        { status: 409 }
      );
    }
    if (task.state === "OPEN" && task.txCreate === signature) return NextResponse.json({ id, state: "OPEN" });
    const updated = await prisma.task.updateMany({
      where: { id, state: { in: ["PENDING", "OPEN"] } },
      data: { state: "OPEN", txCreate: signature },
    });
    return updated.count ? NextResponse.json({ id, state: "OPEN" }) : conflict();
  }

  if (step === "reclaim") {
    // Preserve a verifier settlement record while reconciling an explicit reclaim.
    if (onChain.state !== "refunded") {
      return NextResponse.json(
        { error: `Task is ${onChain.state} on-chain, not refunded.` },
        { status: 409 }
      );
    }
    if (task.state === "REFUNDED") return NextResponse.json({ id, state: "REFUNDED" });
    const updated = await prisma.task.updateMany({
      where: { id, state: { in: ["PENDING", "OPEN", "SUBMITTED", "HELD"] } },
      data: {
        state: "REFUNDED",
        // Cleared because the escrow account is closed and the money is back
        // with the poster. Leaving a stale hold reason would read as though a
        // human still owed this task a decision.
        heldReason: null,
      },
    });
    return updated.count ? NextResponse.json({ id, state: "REFUNDED" }) : conflict();
  }

  // step === "submit"
  if (onChain.state !== "submitted") {
    return NextResponse.json(
      { error: `Task is ${onChain.state} on-chain, not submitted.` },
      { status: 409 }
    );
  }
  if (onChain.submissionHashHex !== task.submissionHash) {
    console.error(
      `[confirm] submission hash mismatch for task ${task.id}: ` +
        `db=${task.submissionHash} chain=${onChain.submissionHashHex}`
    );
    return NextResponse.json(
      {
        error:
          "The submission sealed on-chain does not match the submission on record.",
      },
      { status: 409 }
    );
  }

  const workerAddress = onChain.worker?.toBase58();
  if (!workerAddress || workerAddress !== task.workerAddress) return conflict();
  if (task.state === "SUBMITTED" && task.txSubmit === signature) {
    return NextResponse.json({ id, state: "SUBMITTED" });
  }
  const updated = await prisma.task.updateMany({
    where: { id, state: { in: ["OPEN", "SUBMITTED"] }, workerAddress, submissionHash: onChain.submissionHashHex },
    data: { state: "SUBMITTED", txSubmit: signature, submittedAt: task.submittedAt ?? new Date() },
  });
  return updated.count ? NextResponse.json({ id, state: "SUBMITTED" }) : conflict();
}
