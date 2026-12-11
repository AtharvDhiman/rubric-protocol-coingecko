/**
 * Run verification and settle on-chain for an interactive or background request.
 *
 * SERVER ONLY. This is one of the two routes that signs with the verifier key (the
 * other is the human-review route, which shares every check below).
 *
 * The order of operations is deliberate and should not be rearranged:
 *
 *   1. prepareRuling (lib/server/judging.ts): re-read the task FROM THE CHAIN, not
 *      from Postgres, which is a cache. Refuse a task the chain says is already
 *      terminal (a double-submitted verdict must not double-pay). Require the stored
 *      clauses to hash to the sealed hash, and the stored submission to hash to the one
 *      the worker committed. If what we would judge is not what was sealed, we must
 *      not judge at all.
 *   2. PREFLIGHT the verifier: is the key one the chain trusts, and can the wallet pay?
 *      The judge is the expensive step - API quota and up to five minutes - and its
 *      decision is thrown away if the settlement then cannot be paid for. On failure the
 *      task is left EXACTLY as it was, not marked held.
 *   3. Fetch CoinGecko evidence for any explicitly tagged rubric clauses. An outage
 *      holds the task for retry before the judge has seen it.
 *   4. Run the judge with that evidence, if any.
 *   5. If the judge held the task, record HELD and DO NOT touch the chain. A hold
 *      because the judge could not be ASKED is recorded as operational and stores no
 *      ruling; a hold because it could not settle is a judgement hold and stores its
 *      verdict (see HoldKind in lib/verifier.ts).
 *   6. Otherwise sign and send the verdict (settleVerdict), then record the result. If
 *      THAT fails the task is held for an OPERATIONAL reason (lib/holds.ts), which is
 *      not a ruling on the work and is shown as such.
 */

import "server-only";

import { NextResponse } from "next/server";
import { combineAgentReviews } from "@/lib/agent-verification";
import { DEMO_MODE, DEMO_WRITE_MESSAGE } from "@/lib/demo";
import type { Prisma } from "@prisma/client";
import { prisma, serializeBigInts } from "@/lib/db";
import { hashVerdictHex } from "@/lib/hash";
import { runVerdict } from "@/lib/verifier";
import {
  coinGeckoAddressesFromClauses,
  clausesRequestCoinGecko,
  fetchCoinGeckoSolanaSnapshot,
  formatCoinGeckoEvidence,
  type CoinGeckoSolanaSnapshot,
} from "@/lib/coingecko-market";
import { operationalHold } from "@/lib/holds";
import { evaluateMarketClauses, marketReviewAgrees, type MarketCheck } from "@/lib/market-policy";
import { acquireAutomationLease, releaseAutomationLease } from "@/lib/server/automation-lease";
import {
  prepareRuling,
  settleVerdict,
  verifierCanSettle,
  type Failure,
} from "@/lib/server/judging";

const respond = (failure: Failure) =>
  NextResponse.json(failure.body, { status: failure.status });

async function holdMarketVerification(id: string, marketChecks: MarketCheck[], extra: object = {}) {
  const heldReason = marketChecks.find(check => check.result === "HOLD")?.reason
    ?? "An agent disagreed with the deterministic market comparison. Escrow requires human review.";
  const retryable = marketChecks.every(check => check.policy) && marketChecks.some(check => check.result === "HOLD");
  const published = { ...extra, outcome: "needs_manual_review", approved: false,
    clauses: [], confidence: 0, summary: heldReason, marketChecks };
  await prisma.task.update({ where: { id }, data: {
    state: "HELD", heldReason: retryable ? operationalHold(heldReason) : heldReason, confidence: 0, decidedAt: new Date(),
    verdictJson: published as unknown as Prisma.InputJsonValue, verdictReasoningHash: hashVerdictHex(published),
  } });
  return NextResponse.json({ outcome: "needs_manual_review", heldReason, confidence: 0, verdict: published });
}

export async function verifyTask(id: string, options: { background?: boolean } = {}) {
  // No database, so there is nothing to write to. Say so plainly rather than
  // failing with a connection error, or worse, appearing to succeed.
  if (DEMO_MODE) {
    return NextResponse.json({ error: DEMO_WRITE_MESSAGE }, { status: 503 });
  }

  const key = `task:${id}`;
  const token = await acquireAutomationLease(key);
  if (!token) {
    return NextResponse.json(
      { error: "Verification is in progress for this task.", code: "VERIFICATION_IN_PROGRESS" },
      { status: 409 }
    );
  }
  try {
    return await verifyLockedTask(id, options.background === true);
  } finally {
    await releaseAutomationLease(key, token);
  }
}

async function verifyLockedTask(id: string, background: boolean) {
  // --- 1. Is this task one we may rule on, according to the chain? --------------
  const prepared = await prepareRuling(id, { label: "verify", background });
  if (!prepared.ok) return respond(prepared.failure);
  const { task, creator } = prepared.ready;

  // --- 2. PREFLIGHT. Can the verifier actually settle what is about to be decided?
  //
  // Everything above is cheap. The judge is not. On failure the task is deliberately
  // left EXACTLY as it was: still Submitted, nothing marked held. An empty wallet says
  // nothing about the work, so it must not be recorded as a hold on the work, and
  // leaving the row alone means it is simply picked up again once the wallet is funded
  // (scripts/retry-stuck.ts). The wallet being low is NOT a failure here - only being
  // unable to settle is.
  const preflight = await verifierCanSettle("verify", task.id);
  if (!preflight.ok) return respond(preflight.failure);

  // --- 3. Optional CoinGecko market agent ---------------------------------------
  // Only clauses explicitly tagged COINGECKO_TOKEN:<mint> trigger API lookups.
  let marketEvidence: CoinGeckoSolanaSnapshot[] | undefined;
  let marketChecks: MarketCheck[] = [];
  if (clausesRequestCoinGecko(task.clauses)) {
    if (evaluateMarketClauses(task.clauses, []).some(check => !check.policy)) {
      return holdMarketVerification(id, evaluateMarketClauses(task.clauses, []));
    }
    let addresses: string[];
    try {
      addresses = coinGeckoAddressesFromClauses(task.clauses);
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Invalid CoinGecko token marker." },
        { status: 422 }
      );
    }
    if (addresses.length === 0) {
      return NextResponse.json(
        { error: "Use COINGECKO_TOKEN:<Solana mint address> in a clause to request live market evidence." },
        { status: 422 }
      );
    }
    try {
      marketEvidence = await Promise.all(addresses.map(fetchCoinGeckoSolanaSnapshot));
    } catch (error) {
      console.error("[verify] CoinGecko market evidence unavailable:", error instanceof Error ? error.name : "unknown");
      // A simultaneous ruling may already have updated this record.
      await prisma.task.updateMany({
        where: { id, state: "SUBMITTED" },
        data: {
          state: "HELD",
          heldReason: operationalHold(
            "CoinGecko evidence is unavailable. The judge has not ruled and the escrow is untouched. Verification can be retried."
          ),
        },
      });
      return NextResponse.json(
        {
          error: "CoinGecko evidence could not be fetched. This attempt did not run the judge.",
          code: "MARKET_EVIDENCE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }
    marketChecks = evaluateMarketClauses(task.clauses, marketEvidence);
    if (marketChecks.some(check => check.result === "HOLD")) {
      return holdMarketVerification(id, marketChecks, { marketEvidence });
    }
  }

  // --- 4. Judge ------------------------------------------------------------------
  // prepareRuling guarantees both are present; the types do not know that.
  const rubric = { title: task.title, clauses: task.clauses };
  const submission = { content: task.submissionContent as string, workerAddress: task.workerAddress as string };
  const marketContext = marketEvidence && formatCoinGeckoEvidence(marketEvidence);
  const primary = runVerdict(rubric, submission, { marketContext });
  // Both agents read the same sealed inputs and snapshot. Neither sees the other's answer.
  const marketReview = marketEvidence
    ? await Promise.all([
      primary,
      runVerdict(rubric, submission, { marketContext, role: "market-auditor" }),
    ]).then(([judge, auditor]) => combineAgentReviews(judge, auditor))
    : null;
  const verdict = marketReview ? marketReview.verdict : await primary;
  const published = marketReview
    ? { ...verdict.published, marketEvidence, marketChecks, agentReview: marketReview.agentReview }
    : verdict.published;

  if (marketReview && verdict.outcome !== "needs_manual_review" && !marketReviewAgrees(marketChecks, verdict.clauses)) {
    return holdMarketVerification(id, marketChecks, {
      marketEvidence, agentReview: { ...marketReview.agentReview, agreement: "disagreed" },
    });
  }
  const finalChecks = marketEvidence ? evaluateMarketClauses(task.clauses, marketEvidence) : [];
  if (finalChecks.some(check => check.result === "HOLD")) {
    return holdMarketVerification(id, finalChecks, { marketEvidence });
  }

  // --- 4. Held: record it, touch nothing on-chain --------------------------------
  if (verdict.outcome === "needs_manual_review") {
    // The judge could not be ASKED (out of quota, too slow, down). It formed no view
    // of the work, so there is no ruling to record: no verdict, no confidence, no
    // decision time. Storing the empty placeholder ruling would show the reader "the
    // judge was 0% sure", and would hide the task from scripts/retry-stuck.ts, which
    // only retries operational holds. The state alone changes, and the reason says
    // what happened.
    if (verdict.holdKind === "operational") {
      const reason = verdict.heldReason ?? "The judge could not be reached, so nothing was decided.";
      console.error(`[verify] judge unavailable for task ${task.id}: ${reason}`);
      await prisma.task.update({
        where: { id },
        data: { state: "HELD", heldReason: operationalHold(reason) },
      });
      return NextResponse.json(
        {
          error: "The judge could not be reached. Nothing was decided and this task is on hold.",
          code: "JUDGE_UNAVAILABLE",
        },
        { status: 503 }
      );
    }

    const updated = await prisma.task.update({
      where: { id },
      data: {
        state: "HELD",
        verdictJson: published as unknown as Prisma.InputJsonValue,
        verdictReasoningHash: hashVerdictHex(published),
        confidence: verdict.confidence,
        heldReason: verdict.heldReason ?? "The judge was not confident enough to settle.",
        decidedAt: new Date(),
      },
    });
    return NextResponse.json(
      serializeBigInts({
        outcome: verdict.outcome,
        heldReason: updated.heldReason,
        confidence: verdict.confidence,
        verdict: published,
      })
    );
  }

  // --- 5. Settle -----------------------------------------------------------------
  const settled = await settleVerdict({
    task,
    creator,
    approved: verdict.approved,
    confidence: verdict.confidence,
    published,
    label: "verify",
    onFailure: "hold",
  });
  if (!settled.ok) return respond(settled.failure);

  return NextResponse.json(
    serializeBigInts({
      outcome: verdict.outcome,
      approved: verdict.approved,
      confidence: verdict.confidence,
      signature: settled.signature,
      state: settled.updated.state,
      verdict: published,
    })
  );
}
