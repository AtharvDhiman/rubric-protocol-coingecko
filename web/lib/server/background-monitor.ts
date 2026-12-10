import "server-only";

import type { Prisma } from "@prisma/client";
import { DEMO_MODE } from "@/lib/demo";
import { prisma } from "@/lib/db";
import { operationalHold } from "@/lib/holds";
import { SAMPLE_ROW_WHERE } from "@/lib/sample-data";
import { DEFAULT_MIN_AGE_MS } from "@/lib/stuck-tasks";
import { acquireAutomationLease, releaseAutomationLease } from "./automation-lease";
import { verifyTask } from "./verify-task";
import { getVerifierHealth } from "./verifier-health";
import { reconcilePendingSettlements } from "./settlement-attempt";
import { publishScoutNotifications } from "./scout-notifications";

const MONITOR = "verification-monitor";
const MONITOR_MAX_AGE_MS = 26 * 60 * 60_000;

function eligibleTasks(now: Date): Prisma.TaskWhereInput {
  const cutoff = new Date(now.getTime() - DEFAULT_MIN_AGE_MS);
  return {
    NOT: SAMPLE_ROW_WHERE,
    submissionContent: { not: "" },
    workerAddress: { not: "" },
    OR: [
      { state: "SUBMITTED", submittedAt: { lte: cutoff } },
      { state: "SUBMITTED", submittedAt: null, updatedAt: { lte: cutoff } },
      { state: "HELD", heldReason: { startsWith: operationalHold("") }, updatedAt: { lte: cutoff } },
    ],
  };
}

async function retry(id: string) {
  const response = await verifyTask(id, { background: true });
  const result = await response.json();
  if (result.signature) return "settled";
  if (result.outcome === "needs_manual_review") return "human_review";
  if (result.code === "VERIFICATION_IN_PROGRESS" || result.code === "NOT_RETRYABLE") return "skipped";
  if (["settled", "refunded", "SETTLED", "REFUNDED"].includes(result.state)) return "reconciled";
  console.warn("[monitor] verification pending", { id, status: response.status, code: result.code });
  return "retry_pending";
}

export async function runBackgroundMonitor() {
  const token = await acquireAutomationLease(MONITOR);
  if (!token) return null;
  try {
    const where = eligibleTasks(new Date());
    const [health, reconciled] = await Promise.all([
      getVerifierHealth(),
      reconcilePendingSettlements(),
    ]);
    const eligible = await prisma.task.count({ where });
    if (!health.ok) console.warn("[monitor] verifier health", { level: health.level, canSettle: health.canSettle });
    const operator = process.env.MARKET_OPERATOR_ADDRESS;
    if (!health.ok && operator) {
      await publishScoutNotifications(prisma, [{ wallet: operator, kind: "verifier",
        eventKey: `verifier:${new Date().toISOString().slice(0, 10)}:${health.level}`,
        message: `Verifier health needs attention (${health.level}). Check Rubric Stats.` }]).catch(() => {
        console.error("[monitor] could not deliver verifier health notification");
      });
    }

    let outcome = health.canSettle ? reconciled > 0 ? "reconciled" : "idle" : "verifier_unavailable";
    let attempted = 0;
    if (health.canSettle && eligible > 0) {
      // Run at most one verification within the function time budget. Rotate older
      // failures behind untried tasks and earlier retries so they cannot block the queue.
      const task = await prisma.task.findFirst({
        where,
        orderBy: [{ backgroundAttemptedAt: { sort: "asc", nulls: "first" } }, { updatedAt: "asc" }, { id: "asc" }],
        select: { id: true },
      });
      if (task) {
        attempted = 1;
        try {
          outcome = await retry(task.id);
        } catch (error) {
          outcome = "retry_failed";
          console.error("[monitor] verification failed:", error instanceof Error ? error.name : "unknown");
        }
      }
    }

    const summary = { checkedAt: new Date(), verifierLevel: health.level, canSettle: health.canSettle, eligible, attempted, outcome };
    return await prisma.automationMonitor.upsert({
      where: { id: MONITOR },
      create: { id: MONITOR, ...summary },
      update: summary,
    });
  } finally {
    await releaseAutomationLease(MONITOR, token);
  }
}

export async function readBackgroundMonitor() {
  if (DEMO_MODE || !process.env.CRON_SECRET) return { status: "disabled" } as const;
  try {
    const latest = await prisma.automationMonitor.findUnique({ where: { id: MONITOR } });
    if (!latest) return { status: "waiting" } as const;
    const stale = Date.now() - latest.checkedAt.getTime() > MONITOR_MAX_AGE_MS;
    return { status: stale ? "overdue" : "active", latest } as const;
  } catch (error) {
    console.error("[monitor] could not read status:", error instanceof Error ? error.name : "unknown");
    return { status: "unavailable" } as const;
  }
}
