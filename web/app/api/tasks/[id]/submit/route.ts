/**
 * POST /api/tasks/[id]/submit
 *
 * Store a worker's deliverable and return its hash, which the worker then
 * commits on-chain with `submit_work`. The server does not sign anything here -
 * the worker's own wallet does, because the signature is what binds the payout
 * address to them.
 */

import { NextResponse } from "next/server";
import { DEMO_MODE, DEMO_WRITE_MESSAGE } from "@/lib/demo";
import { PublicKey } from "@solana/web3.js";
import { prisma } from "@/lib/db";
import { hashSubmissionHex } from "@/lib/hash";
import { verifyWorkerProof } from "@/lib/server/worker-auth";
import type { WorkerProof } from "@/lib/worker-auth";
import { readBoundedJson } from "@/lib/server/bounded-json";
import { checkTaskRequestBudget } from "@/lib/server/task-request-budget";

export const runtime = "nodejs";

/** Long enough for a real deliverable, short enough to bound the judge's input. */
const MAX_SUBMISSION_CHARS = 20_000;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  // No database, so there is nothing to write to. Say so plainly rather than
  // failing with a connection error, or worse, appearing to succeed.
  if (DEMO_MODE) {
    return NextResponse.json({ error: DEMO_WRITE_MESSAGE }, { status: 503 });
  }

  const { id } = await context.params;

  const body = await readBoundedJson(request, 128 * 1024);
  if (!body.ok) return NextResponse.json({ error: "Could not read the submission." }, { status: body.status });

  const { content, workerAddress, proof } = (body.value ?? {}) as Record<string, unknown>;

  if (typeof content !== "string" || content.trim().length === 0) {
    return NextResponse.json(
      { error: "A submission cannot be empty." },
      { status: 400 }
    );
  }
  if (content.length > MAX_SUBMISSION_CHARS) {
    return NextResponse.json(
      { error: `Submissions are limited to ${MAX_SUBMISSION_CHARS} characters.` },
      { status: 400 }
    );
  }
  if (typeof workerAddress !== "string") {
    return NextResponse.json(
      { error: "workerAddress must be a valid Solana address." },
      { status: 400 }
    );
  }
  try {
    new PublicKey(workerAddress);
  } catch {
    return NextResponse.json(
      { error: "workerAddress must be a valid Solana address." },
      { status: 400 }
    );
  }

  const limited = await checkTaskRequestBudget(request, "submit");
  if (limited) return limited;

  const task = await prisma.task.findUnique({ where: { id } });
  if (!task || task.state === "PENDING") {
    return NextResponse.json({ error: "Task not found." }, { status: 404 });
  }
  if (task.state !== "OPEN") {
    return NextResponse.json(
      { error: `This task is ${task.state.toLowerCase()} and is not accepting work.` },
      { status: 409 }
    );
  }
  if (task.deadline.getTime() <= Date.now()) {
    return NextResponse.json(
      { error: "The work window for this task has closed." },
      { status: 409 }
    );
  }

  const submissionHash = hashSubmissionHex(content);

  // Prove the caller actually holds `workerAddress` before letting them write.
  //
  // Until this existed the field was just a string in a request body, so anyone
  // could overwrite a submission another worker had staged but not yet sealed -
  // not to steal the bounty, which only the chain can direct, but to break an
  // honest worker's submission so their task got held instead of judged.
  //
  // The signature covers the task, the wallet and a hash of this exact body, so
  // it cannot be replayed onto different content or a different task, and it is
  // only accepted within a few minutes of being issued.
  const auth = verifyWorkerProof({
    taskId: id,
    workerAddress,
    submissionHash,
    proof: proof as WorkerProof | undefined,
  });
  if (!auth.ok) {
    return NextResponse.json({ error: auth.reason }, { status: auth.status });
  }

  // Nobody but the worker who staged it may replace a submission. Signature or
  // not, silently overwriting someone else's staged work is not something this
  // endpoint should do.
  if (
    task.submissionContent &&
    task.workerAddress &&
    task.workerAddress !== workerAddress
  ) {
    return NextResponse.json(
      { error: "Another worker has already submitted to this task." },
      { status: 409 }
    );
  }

  const updated = await prisma.task.updateMany({
    where: {
      id, state: "OPEN", deadline: { gt: new Date() },
      OR: [{ workerAddress: null }, { workerAddress, submissionHash: task.submissionHash }],
    },
    data: {
      submissionContent: content,
      submissionHash,
      workerAddress,
      // State stays OPEN until the on-chain submit_work is confirmed. The row
      // must never claim a chain state that has not been verified.
    },
  });

  if (!updated.count) {
    return NextResponse.json({ error: "The staged submission changed. Refresh before trying again." }, { status: 409 });
  }
  return NextResponse.json({ id, submissionHash });
}
