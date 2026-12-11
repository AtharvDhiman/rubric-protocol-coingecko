import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";
import { isSampleRow } from "@/lib/sample-data";
import { hashVerdictHex } from "@/lib/hash";
import { replayArchivedMarketChecks } from "@/lib/archived-market-replay";
import { PublicKey } from "@solana/web3.js";
import { fetchTask, verifyFinalizedVerdictReceipt } from "@/lib/server/program";
import { checkTaskRequestBudget } from "@/lib/server/task-request-budget";
import { archivedHumanHold, verifyArchivedReviewerAttestation } from "@/lib/server/review-auth";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) return NextResponse.json({ error: "Live receipts are unavailable." }, { status: 503 });
  const { id } = await context.params;
  const limited = await checkTaskRequestBudget(request, "evidence");
  if (limited) return limited;
  const task = await prisma.task.findUnique({
    where: { id },
    include: { humanReviewHolds: { orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: 10 } },
  });
  if (!task || isSampleRow(task) || (!task.verdictJson && !task.humanReviewHolds.length)) {
    return NextResponse.json({ error: "Published evidence not found." }, { status: 404 });
  }
  const calculated = task.verdictJson ? hashVerdictHex(task.verdictJson) : null;
  const [chain, attempt] = await Promise.all([
    fetchTask(new PublicKey(task.creatorAddress), task.onchainTaskId, "finalized").catch(() => null),
    task.txSettle ? prisma.settlementAttempt.findUnique({ where: { signature: task.txSettle },
      select: { taskId: true, status: true, lastValidBlockHeight: true } }) : null,
  ]);
  const onchain = chain?.reasoningHashHex ?? null;
  const digestMatches = Boolean(onchain && calculated && onchain === calculated &&
    (!task.verdictReasoningHash || task.verdictReasoningHash === calculated));
  const isRuling = chain?.approved === true ? chain.state === "settled" :
    chain?.approved === false && chain.state === "refunded";
  const receipt = task.txSettle && chain && isRuling && calculated && digestMatches && chain.approved !== null && chain.confidence !== null
    ? await verifyFinalizedVerdictReceipt(task.txSettle, chain.address, {
      approved: chain.approved, confidence: chain.confidence, reasoningHashHex: calculated,
    }).catch(() => ({ status: "unavailable" } as const))
    : null;
  const body = {
    id: task.id, signature: receipt?.status === "verified" ? task.txSettle : null, state: chain?.state ?? "unverified",
    receipt: receipt?.status === "verified" ? { status: receipt.status, slot: receipt.slot } :
      { status: receipt?.status ?? "unverified" },
    evidence: task.verdictJson, sha256: calculated, storedSha256: task.verdictReasoningHash,
    onChainSha256: onchain,
    replay: replayArchivedMarketChecks(task.verdictJson),
    reviewerAttestation: verifyArchivedReviewerAttestation(task.verdictJson, task.id, task.clauses.length),
    recentHumanHolds: task.humanReviewHolds.map(archivedHumanHold),
    settlementAttempt: receipt?.status === "verified" && attempt?.taskId === task.id && attempt.status === "finalized"
      ? { status: attempt.status, lastValidBlockHeight: attempt.lastValidBlockHeight } : null,
    status: !onchain || !calculated ? "unanchored" :
      !digestMatches || receipt?.status === "mismatch" ? "mismatch" :
        receipt?.status === "verified" ? "matched" : "unverified",
  };
  const download = new URL(request.url).searchParams.get("download") === "1";
  return NextResponse.json(body, { headers: download ? { "content-disposition": `attachment; filename="rubric-${task.id}.json"` } : {} });
}
