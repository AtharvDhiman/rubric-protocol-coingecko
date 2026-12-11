/**
 * /review - the held tasks, most urgent first.
 *
 * A worklist, not a control. Anyone may read it (held tasks are on the public docket
 * already); ruling on one needs an allowlisted reviewer wallet and happens on the task's
 * own page. See docs/dispute-design.md.
 *
 * "Most urgent" means the soonest the poster can reclaim: after that date a held task
 * can be refunded to the poster whatever the merit of the work, so it is the date a
 * reviewer is racing.
 */

import Link from "next/link";
import { prisma } from "@/lib/db";
import { DEMO_MODE, demoTasks, isSampleTask } from "@/lib/demo";
import { MetaRow } from "@/components/MetaRow";
import { formatRecordNumber } from "@/lib/task-id";
import { formatUsdc } from "@/lib/task-view";
import { isOperationalHold } from "@/lib/holds";
import { withoutSamples } from "@/lib/sample-data";
import { reclaimOpensAt } from "@/lib/held-copy";

export const dynamic = "force-dynamic";

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
    .format(date)
    .toUpperCase();
}

function currentTime(): Date {
  return new Date();
}

export default async function ReviewQueuePage() {
  let held: Array<{
    id: string;
    onchainTaskId: bigint;
    title: string;
    bountyAmount: bigint;
    deadline: Date;
    heldReason: string | null;
  }> = [];
  let dbReachable = true;

  try {
    if (DEMO_MODE) {
      held = demoTasks().filter((t) => t.state === "HELD");
    } else {
      held = await prisma.task.findMany({
        // Never a sample row on mainnet. See lib/sample-data.ts.
        where: withoutSamples({ state: "HELD" }),
        select: {
          id: true,
          onchainTaskId: true,
          title: true,
          bountyAmount: true,
          deadline: true,
          heldReason: true,
        },
        take: 100,
      });
    }
  } catch (error) {
    console.error("[review queue] database unreachable:", error instanceof Error ? error.name : "unknown");
    dbReachable = false;
  }

  held.sort((a, b) => reclaimOpensAt(a.deadline).getTime() - reclaimOpensAt(b.deadline).getTime());
  const now = currentTime();

  return (
    <article>
      <header className="app-intro">
        <h1 className="page-title">Review queue</h1>
        <p className="page-lede">
          Open a held matter to review its evidence. An authorized reviewer can sign a settlement ruling
          or record why the escrow should stay on hold.
        </p>
        <p className="page-lede" style={{ marginTop: 8 }}>
          The date is when the poster can reclaim the bounty. After it, a held matter can be
          refunded whatever the merit of the work, so it is the date a reviewer is racing.
        </p>
      </header>

      <section className="app-card app-ledger app-ledger--review" aria-label="Held matters">
        <div className="label app-ledger-head">
          <span>Nº</span><span>MATTER</span><span>HELD BECAUSE</span><span>BOUNTY</span><span>RECLAIMABLE</span>
        </div>

        {!dbReachable && (
          <p style={{ fontSize: 15, color: "var(--text-muted)", padding: "24px 0" }}>
            The record store is unavailable. The chain is unaffected.
          </p>
        )}

        {dbReachable && held.length === 0 && (
          <p style={{ fontSize: 15, color: "var(--text-muted)", padding: "24px 0" }}>
            Nothing is held. Every submitted matter has been decided or is still being judged.
          </p>
        )}

        {held.map((task) => {
          const opens = reclaimOpensAt(task.deadline);
          return (
            <Link
              key={task.id}
              href={`/task/${task.id}`}
              className="record-row"
            >
              <span className="data" style={{ color: "var(--accent)" }}>
                {formatRecordNumber(task.onchainTaskId)}
              </span>
              <span>
                {task.title}
                {isSampleTask(task.id) && (
                  <span className="label" style={{ color: "var(--warning)", marginLeft: 8 }}>
                    SAMPLE
                  </span>
                )}
              </span>
              {/* Operational: nothing was ruled on (an outage on our side). Judgement:
                  the judge looked and could not settle it. They need different people. */}
              <span className="label" data-label="Held because">
                {isOperationalHold(task.heldReason) ? "OUTAGE" : "JUDGE UNSURE"}
              </span>
              <span className="data" data-label="Bounty (USDC)">
                {formatUsdc(task.bountyAmount)}
              </span>
              <span
                className="data"
                data-label="Reclaimable"
                style={{
                  color: now.getTime() > opens.getTime() ? "var(--negative)" : "var(--text-muted)",
                }}
              >
                {now.getTime() > opens.getTime() ? "NOW" : formatDate(opens)}
              </span>
            </Link>
          );
        })}
      </section>

      <MetaRow
        footnote="Ruling needs an allowlisted reviewer wallet. See docs/dispute-design.md."
        record="RECORD INDEX · REVIEW QUEUE"
      />
    </article>
  );
}
