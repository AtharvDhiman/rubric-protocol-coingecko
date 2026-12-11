import "server-only";

import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { prisma } from "@/lib/db";

export async function claimResearchRead(request: Request) {
  if (process.env.NODE_ENV === "test" || !process.env.DATABASE_URL) return true;
  const hint = process.env.VERCEL ? request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() : null;
  const now = new Date().toISOString().slice(0, 13);
  const address = hint && isIP(hint) ? hint : "shared";
  const key = "research:" + now + ":" + createHash("sha256").update(now + ":" + address).digest("hex");
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "CoinGeckoUsage" ("key","count") VALUES (${key}, 1)
    ON CONFLICT ("key") DO UPDATE SET "count" = "CoinGeckoUsage"."count" + 1
    WHERE "CoinGeckoUsage"."count" < 30 RETURNING "count"
  `;
  return rows.length > 0;
}
