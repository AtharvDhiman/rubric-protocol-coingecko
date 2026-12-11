import "server-only";
import { prisma } from "@/lib/db";

const day = 86_400_000;
const batchSize = 500;

/** A bounded daily sweep. Public observations and all task/settlement records are retained. */
export async function retainScoutHistory(now: Date, publicAgentId: string) {
  const cutoff = (days: number) => new Date(now.getTime() - days * day);
  const marker = "retention:" + now.toISOString().slice(0, 10);
  await prisma.$transaction(async tx => {
    const first = await tx.coinGeckoUsage.createMany({ data: { key: marker, count: 0 }, skipDuplicates: true });
    if (first.count === 0) return;
    await tx.$executeRaw`
      DELETE FROM "MarketCommand" WHERE "id" IN (
        SELECT "id" FROM "MarketCommand" WHERE "acceptedAt" < ${cutoff(7)} ORDER BY "acceptedAt" LIMIT ${batchSize})
    `;
    await tx.$executeRaw`
      DELETE FROM "CoinGeckoUsage" WHERE "key" IN (
        SELECT "key" FROM "CoinGeckoUsage" WHERE ("key" LIKE 'minute:%' AND "key" < ${'minute:' + cutoff(7).toISOString().slice(0, 16)})
          OR ("key" LIKE 'demo:minute:%' AND "key" < ${'demo:minute:' + cutoff(7).toISOString().slice(0, 16)})
          OR ("key" LIKE 'research:%' AND "key" < 'research:' || ${cutoff(7).toISOString().slice(0, 13)})
          OR ("key" LIKE 'task-budget:%' AND "key" < 'task-budget:' || ${cutoff(2).toISOString().slice(0, 16)})
          OR ("key" LIKE 'retention:%' AND "key" < ${'retention:' + cutoff(90).toISOString().slice(0, 10)})
        ORDER BY "key" LIMIT ${batchSize * 4})
    `;
    await tx.$executeRaw`
      DELETE FROM "MarketSnapshot" s USING (
        SELECT s."runId", s."network", s."mint" FROM "MarketSnapshot" s
        JOIN "MarketRun" r ON r."id" = s."runId"
        WHERE r."agentId" <> ${publicAgentId} AND r."status" IN ('succeeded','failed') AND s."observedAt" < ${cutoff(90)}
        ORDER BY s."observedAt" LIMIT ${batchSize}
      ) old WHERE s."runId" = old."runId" AND s."network" = old."network" AND s."mint" = old."mint"
    `;
    await tx.$executeRaw`
      DELETE FROM "MarketRun" WHERE "id" IN (
        SELECT r."id" FROM "MarketRun" r WHERE r."agentId" <> ${publicAgentId}
          AND r."status" IN ('succeeded','failed') AND r."finishedAt" < ${cutoff(180)}
          AND NOT EXISTS (SELECT 1 FROM "MarketSnapshot" s WHERE s."runId" = r."id")
        ORDER BY r."finishedAt" LIMIT ${batchSize})
    `;
    await tx.$executeRaw`
      DELETE FROM "ScoutNotification" WHERE "id" IN (
        SELECT "id" FROM "ScoutNotification" WHERE "taskId" IS NULL AND "readAt" < ${cutoff(90)}
        ORDER BY "readAt" LIMIT ${batchSize})
    `;
    await tx.$executeRaw`
      DELETE FROM "ScoutTick" WHERE "id" IN (
        SELECT "id" FROM "ScoutTick" WHERE "startedAt" < ${cutoff(180)} ORDER BY "startedAt" LIMIT ${batchSize})
    `;
  });
}
