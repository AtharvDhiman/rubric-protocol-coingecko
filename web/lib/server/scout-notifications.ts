import "server-only";

import type { Prisma } from "@prisma/client";
import type { MarketSignal } from "@/lib/market-signals";
import type { PoolObservation } from "@/lib/market-scout";

type Writer = Pick<Prisma.TransactionClient, "scoutNotification">;

export function publishScoutNotifications(writer: Writer, events: Prisma.ScoutNotificationCreateManyInput[]) {
  if (!events.length) return Promise.resolve();
  return writer.scoutNotification.createMany({ data: events, skipDuplicates: true });
}

export function marketNotificationEvents(wallet: string, now: Date, observations: { pool: PoolObservation; signals: MarketSignal[] }[]) {
  const day = now.toISOString().slice(0, 10);
  return observations.flatMap(({ pool, signals }) => signals.map(signal => ({
    wallet,
    eventKey: ["market", day, pool.mint, signal.code].join(":"),
    kind: "market",
    severity: signal.severity,
    message: signal.label + " · " + pool.mint,
    details: { name: pool.name, mint: pool.mint, observedAt: pool.observedAt, value: signal.value,
      threshold: signal.threshold, unit: signal.unit, source: signal.code === "holder-share" ? pool.holderSource ?? pool.sourceUrl : pool.sourceUrl },
  })));
}
