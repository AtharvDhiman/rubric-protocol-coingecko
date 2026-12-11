import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { answerMarketQuestion } from "@/lib/server/market-assistant";
import { readBoundedJson } from "@/lib/server/bounded-json";

export const runtime = "nodejs";
export const maxDuration = 35;

const inputs = z.object({ question: z.string().trim().min(4).max(500) }).strict();

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Origin does not match." }, { status: 403 });
  }
  const body = await readBoundedJson(request, 4096);
  if (!body.ok) return NextResponse.json({ error: "Could not read the research request." }, { status: body.status });
  const parsed = inputs.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Ask a research question of at most 500 characters." }, { status: 400 });
  const { question } = parsed.data;
  try {
    const who = (request.headers.get("x-vercel-forwarded-for") ?? "local").split(",")[0].trim();
    const hour = new Date().toISOString().slice(0, 13);
    const key = `assistant:${createHash("sha256").update(hour + ":" + who).digest("hex")}`;
    const global = `assistant-global:${hour}`;
    const allowModel = process.env.DATABASE_URL ? await prisma.$transaction(async tx => {
      for (const [bucket, ceiling] of [[global, 90], [key, 12]] as const) {
        const claims = await tx.$queryRaw<{ count: number }[]>`
          INSERT INTO "CoinGeckoUsage" ("key","count") VALUES (${bucket},1)
          ON CONFLICT ("key") DO UPDATE SET "count" = "CoinGeckoUsage"."count" + 1
          WHERE "CoinGeckoUsage"."count" < ${ceiling} RETURNING "count"
        `;
        if (claims.length === 0) throw new Error("ASSISTANT_LIMIT");
      }
      return true;
    }) : false;
    return NextResponse.json(await answerMarketQuestion(question, allowModel));
  } catch (error) {
    if (error instanceof Error && error.message === "ASSISTANT_LIMIT") {
      return NextResponse.json({ error: "Research quota reached. Try again in the next hour." }, { status: 429 });
    }
    return NextResponse.json({ error: "This research source is unavailable. Try again shortly." }, { status: 503 });
  }
}
