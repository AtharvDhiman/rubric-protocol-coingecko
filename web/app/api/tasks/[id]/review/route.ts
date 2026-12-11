/**
 * POST /api/tasks/[id]/review - a human reviewer rules on a HELD task.
 *
 * SERVER ONLY, and it settles real escrow: it signs the on-chain verdict with the
 * VERIFIER key, exactly as the AI route does. The reviewer's wallet authenticates the
 * request; it does not sign the verdict. So a reviewer is an off-chain role the operator
 * grants, as trusted as the verifier. See docs/dispute-design.md - this is operational
 * dispute handling for a single-verifier MVP, not decentralisation.
 *
 * The order is deliberate. Each step refuses before the next, more expensive or more
 * dangerous one:
 *
 *   1. Review is enabled at all (REVIEWER_ADDRESSES is set).
 *   2. The caller names a wallet on the allowlist. Checked BEFORE any signature work.
 *   3. The ruling is complete: a pass or fail and a reason for EVERY clause. The outcome
 *      is not an input; it is derived from the clauses.
 *   4. The signature is valid, fresh, and binds this task, this reviewer and this exact
 *      ruling. Authentication comes BEFORE any chain read, so an unauthenticated caller
 *      cannot make the server spend RPC calls or touch the database.
 *   5. The reviewer is not the poster or the worker.
 *   6. prepareRuling: the task is HELD, the chain agrees it is still Submitted, and the
 *      stored clauses and submission are the sealed ones. The same checks as the AI.
 *   7. The outcome goes through the same guards the AI's does.
 *   8. Signed HOLD notes are published as separate receipts after the sealed checks.
 *      Resolutions proceed to verifier preflight, market guards and settlement.
 */

import { NextResponse } from "next/server";
import { DEMO_MODE, DEMO_WRITE_MESSAGE } from "@/lib/demo";
import { prisma, serializeBigInts } from "@/lib/db";
import { isSampleRow } from "@/lib/sample-data";
import { applyVerdictGuards } from "@/lib/verifier";
import {
  REVIEW_CONFIDENCE,
  buildReviewedVerdict,
  decisionApproves,
  decisionHash,
  isReviewer,
  parseReviewers,
  reviewHoldHash,
  validateDecision,
  validateReviewHoldReason,
  type ReviewProof,
} from "@/lib/review";
import { archivedHumanHold, verifyReviewProof } from "@/lib/server/review-auth";
import { hashVerdictHex, MAX_CLAUSES } from "@/lib/hash";
import { readBoundedJson } from "@/lib/server/bounded-json";
import { clausesRequestCoinGecko, coinGeckoAddressesFromClauses, fetchCoinGeckoSolanaSnapshot } from "@/lib/coingecko-market";
import { evaluateMarketClauses, marketReviewAgrees } from "@/lib/market-policy";
import { acquireAutomationLease, releaseAutomationLease } from "@/lib/server/automation-lease";
import {
  prepareRuling,
  settleVerdict,
  verifierCanSettle,
  type Failure,
} from "@/lib/server/judging";

export const runtime = "nodejs";
export const maxDuration = 60;

const respond = (failure: Failure) =>
  NextResponse.json(failure.body, { status: failure.status });

const json = (body: Record<string, unknown>, status: number) =>
  NextResponse.json(body, { status });

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (DEMO_MODE) return json({ error: DEMO_WRITE_MESSAGE }, 503);

  // --- 1. Is review on at all? ---------------------------------------------------
  const reviewers = parseReviewers(process.env.REVIEWER_ADDRESSES);
  if (reviewers.invalid.length > 0) {
    // Counts only. A bad entry can only ever REMOVE a reviewer (parseReviewers fails
    // closed), but the operator should know their list is not what they typed.
    console.error(`[review] ignoring ${reviewers.invalid.length} invalid entr(y/ies) in REVIEWER_ADDRESSES.`);
  }
  if (reviewers.addresses.length === 0) {
    return json({ error: "Human review is not enabled on this deployment.", code: "REVIEW_DISABLED" }, 404);
  }

  const { id } = await context.params;

  const parsedBody = await readBoundedJson(request, 12_000);
  if (!parsedBody.ok) return json({ error: "Could not read the review request." }, parsedBody.status);
  const body = parsedBody.value;
  const { reviewerAddress, decision, proof, kind, reason } =
    typeof body === "object" && body !== null
      ? (body as Record<string, unknown>)
      : ({} as Record<string, unknown>);

  // --- 2. Is the claimed wallet a reviewer? Before any signature work. -----------
  if (typeof reviewerAddress !== "string" || !isReviewer(reviewerAddress, reviewers)) {
    return json({ error: "That wallet is not a reviewer.", code: "NOT_A_REVIEWER" }, 403);
  }

  // --- 3. Is the ruling complete? ------------------------------------------------
  if (kind !== undefined && kind !== "hold") return json({ error: "Unknown ruling type." }, 400);
  const candidate = decision as { clauses?: unknown } | null;
  const count = Array.isArray(candidate?.clauses) ? candidate.clauses.length : 0;
  const holdReason = kind === "hold" ? validateReviewHoldReason(reason) : null;
  if (kind === "hold" && !holdReason) return json({ error: "Provide a public reason for keeping escrow on HOLD." }, 400);
  if (kind !== "hold" && (count < 1 || count > MAX_CLAUSES)) return json({ error: "The ruling has an invalid clause count." }, 400);
  const parsed = kind === "hold" ? null : validateDecision(decision, count);
  if (parsed && !parsed.ok) return json({ error: parsed.error }, 400);
  const ruling = parsed?.value;

  // --- 4. Does the signature bind THIS task, THIS reviewer and THIS ruling? ------
  const signedProof = proof as ReviewProof | undefined;
  const rulingHash = holdReason ? reviewHoldHash(holdReason) : ruling ? decisionHash(ruling) : null;
  if (!rulingHash) return json({ error: "The ruling is missing." }, 400);
  const receivedAt = new Date();
  const auth = verifyReviewProof({
    taskId: id, reviewerAddress, decisionHash: rulingHash, proof: signedProof, kind, now: receivedAt.getTime(),
  });
  if (!auth.ok) return json({ error: auth.reason }, auth.status);
  if (!signedProof) return json({ error: "A signed receipt is required." }, 401);
  const known = await prisma.task.findUnique({
    where: { id },
    select: { clauses: true, state: true, creatorAddress: true, workerAddress: true },
  });
  if (!known || known.state === "PENDING") return json({ error: "Task not found." }, 404);
  if (ruling && known.clauses.length !== count) return json({ error: "Rule on every sealed clause." }, 400);

  // --- 5. Not your own task. -----------------------------------------------------
  // Cheap, and it stops the accidental and the lazy case. It does not stop a reviewer
  // using a second wallet, and is not claimed to: the allowlist is the real control.
  if (reviewerAddress === known.creatorAddress || reviewerAddress === known.workerAddress) {
    return json(
      { error: "A reviewer cannot rule on a task they posted or worked on.", code: "CONFLICT_OF_INTEREST" },
      403
    );
  }

  const key = `task:${id}`;
  const token = await acquireAutomationLease(key);
  if (!token) return json({ error: "Verification is in progress for this task.", code: "VERIFICATION_IN_PROGRESS" }, 409);
  try {
    if (holdReason) return await recordHumanHold(id, reviewerAddress, holdReason, signedProof, receivedAt);
    if (!ruling) return json({ error: "The ruling is missing." }, 400);
    const accepted = await prisma.marketCommand.createMany({
      data: { id: "review:" + hashVerdictHex({ id, signature: signedProof.signature }), wallet: reviewerAddress, action: "review" },
      skipDuplicates: true,
    });
    if (!accepted.count) return json({ error: "This signed ruling was already used. Sign again to retry.", code: "REVIEW_REPLAY" }, 409);
    return await reviewLockedTask(id, reviewerAddress, ruling, {
      version: 1, taskId: id, reviewerAddress, rulingHash, issuedAt: signedProof.issuedAt, signature: signedProof.signature,
    });
  } finally {
    await releaseAutomationLease(key, token);
  }
}

async function recordHumanHold(id: string, reviewerAddress: string, reason: string, proof: ReviewProof, recordedAt: Date) {
  const prepared = await prepareRuling(id, { label: "human-hold", onlyState: "HELD" });
  if (!prepared.ok) return respond(prepared.failure);
  const { task } = prepared.ready;
  if (isSampleRow(task)) return json({ error: "Task not found." }, 404);
  if (reviewerAddress === task.creatorAddress || reviewerAddress === task.workerAddress) {
    return json({ error: "A reviewer cannot rule on a task they posted or worked on.", code: "CONFLICT_OF_INTEREST" }, 403);
  }
  const record = {
    id: hashVerdictHex({ id, signature: proof.signature }), taskId: id, reviewerAddress, reason,
    signature: proof.signature, issuedAt: new Date(proof.issuedAt), recordedAt,
  };
  const written = await prisma.humanReviewHold.createMany({ data: record, skipDuplicates: true });
  if (!written.count) return json({ error: "This signed HOLD is already on the record.", code: "REVIEW_REPLAY" }, 409);
  return json({ outcome: "hold", state: "HELD", receipt: archivedHumanHold(record) }, 201);
}

async function reviewLockedTask(
  id: string,
  reviewerAddress: string,
  ruling: Parameters<typeof decisionApproves>[0],
  reviewAttestation: { version: 1; taskId: string; reviewerAddress: string; rulingHash: string; issuedAt: string; signature: string },
) {
  // --- 6. May this task be ruled on? The same checks as the AI. ------------------
  const prepared = await prepareRuling(id, { label: "review", onlyState: "HELD" });
  if (!prepared.ok) return respond(prepared.failure);
  const { task, creator } = prepared.ready;
  if (reviewerAddress === task.creatorAddress || reviewerAddress === task.workerAddress) {
    return json({ error: "A reviewer cannot rule on a task they posted or worked on.", code: "CONFLICT_OF_INTEREST" }, 403);
  }
  if (ruling.clauses.length !== task.clauses.length) return json({ error: "Rule on every sealed clause." }, 400);

  // --- 7. The outcome is derived, then goes through the AI's own guards. ---------
  const approved = decisionApproves(ruling);
  const { outcome, heldReason } = applyVerdictGuards(
    { approved, confidence: REVIEW_CONFIDENCE, summary: ruling.summary, clauses: ruling.clauses },
    task.clauses.length,
    0 // A human has no confidence to gate; the other guards still apply.
  );
  if (outcome === "needs_manual_review") {
    // Validation should make this unreachable. If it is reached anyway, refuse rather
    // than settle on a ruling the guards would not let the AI make.
    return json({ error: heldReason ?? "That ruling cannot be settled." }, 400);
  }

  // --- 8. Settle. ----------------------------------------------------------------
  const preflight = await verifierCanSettle("review", task.id);
  if (!preflight.ok) return respond(preflight.failure);

  const humanVerdict = buildReviewedVerdict({
    decision: ruling,
    outcome,
    reviewerAddress,
    rubricTitle: task.title,
    clauseCount: task.clauses.length,
  });
  const previous = task.verdictJson;
  const priorVerdict = previous && typeof previous === "object" && !Array.isArray(previous) && previous.agentReview
    ? { ...humanVerdict, reviewAttestation, agentReview: previous.agentReview, marketEvidence: previous.marketEvidence }
    : { ...humanVerdict, reviewAttestation };
  let published: object = priorVerdict;
  if (clausesRequestCoinGecko(task.clauses)) {
    try {
      const marketEvidence = await Promise.all(coinGeckoAddressesFromClauses(task.clauses).map(fetchCoinGeckoSolanaSnapshot));
      const marketChecks = evaluateMarketClauses(task.clauses, marketEvidence);
      if (!marketReviewAgrees(marketChecks, ruling.clauses)) {
        return json({ error: "The signed ruling requires fresh evidence and must match every sealed market comparison.", code: "MARKET_POLICY_HOLD" }, 409);
      }
      published = { ...priorVerdict, marketEvidence, marketChecks };
    } catch {
      return json({ error: "CoinGecko evidence is unavailable.", code: "MARKET_POLICY_HOLD" }, 503);
    }
  }

  const settled = await settleVerdict({
    task,
    creator,
    approved: outcome === "approved",
    confidence: REVIEW_CONFIDENCE,
    published,
    label: "review",
    // Leave the task as it was: marking it operational would let the retry script hand
    // a task a PERSON was asked to decide back to the AI.
    onFailure: "leave",
  });
  if (!settled.ok) return respond(settled.failure);

  return NextResponse.json(
    serializeBigInts({
      outcome,
      approved: outcome === "approved",
      signature: settled.signature,
      state: settled.updated.state,
      verdict: published,
    })
  );
}
