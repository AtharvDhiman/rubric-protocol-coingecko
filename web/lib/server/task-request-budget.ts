import "server-only";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

const limits = {
  draft: [12, 120],
  confirm: [24, 240],
  submit: [16, 160],
  verify: [10, 60],
  evidence: [20, 120],
} as const;

class TaskBudgetExceeded extends Error {}

export async function checkTaskRequestBudget(request: Request, action: keyof typeof limits) {
  if (!process.env.DATABASE_URL) return null;
  const address = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : null;
  const minute = new Date().toISOString().slice(0, 16);
  const client = createHash("sha256").update(minute + ":" + (address && isIP(address) ? address : "shared")).digest("hex");
  const [perClient, global] = limits[action];
  const prefix = "task-budget:" + minute + ":" + action + ":";
  try {
    await prisma.$transaction(async tx => {
      for (const [key, limit] of [[prefix + "global", global], [prefix + client, perClient]] as const) {
        const rows = await tx.$queryRaw<{ count: number }[]>`
          INSERT INTO "CoinGeckoUsage" ("key","count") VALUES (${key}, 1)
          ON CONFLICT ("key") DO UPDATE SET "count" = "CoinGeckoUsage"."count" + 1
          WHERE "CoinGeckoUsage"."count" < ${limit} RETURNING "count"
        `;
        if (!rows.length) throw new TaskBudgetExceeded();
      }
    });
    return null;
  } catch (error) {
    if (error instanceof TaskBudgetExceeded) {
      return NextResponse.json({ error: "Too many task requests. Try again in a minute." }, {
        status: 429, headers: { "Retry-After": "60" },
      });
    }
    return NextResponse.json({ error: "Task request protection is temporarily unavailable." }, { status: 503 });
  }
}
