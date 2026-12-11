import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DEMO_MODE } from "@/lib/demo";
import { isSampleRow } from "@/lib/sample-data";
import { hashVerdictHex } from "@/lib/hash";
import { replayArchivedMarketChecks } from "@/lib/archived-market-replay";
import { PublicKey } from "@solana/web3.js";
import { fetchTask } from "@/lib/server/program";
import { archivedHumanHold, verifyArchivedReviewerAttestation } from "@/lib/server/review-auth";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (DEMO_MODE) return NextResponse.json({ error: "Live receipts are unavailable." }, { status: 503 });
  const { id } = await context.params;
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
  const body = {
    id: task.id, signature: task.txSettle, state: chain?.state ?? "unverified",
    evidence: task.verdictJson, sha256: calculated, storedSha256: task.verdictReasoningHash,
    onChainSha256: onchain,
    replay: replayArchivedMarketChecks(task.verdictJson),
    reviewerAttestation: verifyArchivedReviewerAttestation(task.verdictJson, task.id, task.clauses.length),
    recentHumanHolds: task.humanReviewHolds.map(archivedHumanHold),
    settlementAttempt: attempt?.taskId === task.id && attempt.status === "finalized"
      ? { status: attempt.status, lastValidBlockHeight: attempt.lastValidBlockHeight } : null,
    status: onchain && calculated ? onchain === calculated ? "matched" : "mismatch" : "unanchored",
  };
  const download = new URL(request.url).searchParams.get("download") === "1";
  return NextResponse.json(body, { headers: download ? { "content-disposition": `attachment; filename="rubric-${task.id}.json"` } : {} });
}
