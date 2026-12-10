import "server-only";

import type { Prisma } from "@prisma/client";

type Writer = Pick<Prisma.TransactionClient, "scoutNotification">;

export function publishScoutNotifications(writer: Writer, events: Prisma.ScoutNotificationCreateManyInput[]) {
  if (!events.length) return Promise.resolve();
  return writer.scoutNotification.createMany({ data: events, skipDuplicates: true });
}

export function marketNotificationEvents(wallet: string, now: Date, observations: { pool: { mint: string }; alerts: string[] }[]) {
  const day = now.toISOString().slice(0, 10);
  return observations.flatMap(({ pool, alerts }) => alerts.map(alert => ({
    wallet,
    eventKey: `market:${day}:${pool.mint}:${alert}`,
    kind: "market",
    message: `${alert} · ${pool.mint}`,
  })));
}
