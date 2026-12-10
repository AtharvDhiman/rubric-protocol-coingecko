import "server-only";

import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";

// Longer than the 300-second invocation limit, so a timed-out invocation
// cannot still act after another worker acquires its lease.
const LEASE_MS = 6 * 60_000;

export async function acquireAutomationLease(id: string) {
  const now = new Date();
  const token = randomUUID();
  const data = { token, expiresAt: new Date(now.getTime() + LEASE_MS) };
  const inserted = await prisma.automationLease.createMany({ data: { id, ...data }, skipDuplicates: true });
  if (inserted.count > 0) return token;
  const replaced = await prisma.automationLease.updateMany({
    where: { id, expiresAt: { lte: now } },
    data,
  });
  return replaced.count > 0 ? token : null;
}

export async function releaseAutomationLease(id: string, token: string) {
  try {
    await prisma.automationLease.deleteMany({ where: { id, token } });
  } catch (error) {
    console.error("[automation] lease release failed:", error instanceof Error ? error.name : "unknown");
  }
}
