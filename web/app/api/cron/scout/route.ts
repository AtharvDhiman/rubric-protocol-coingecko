import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/lib/demo";
import { runMarketSchedule } from "@/lib/server/market-orchestrator";

export const runtime = "nodejs";
export const maxDuration = 120;
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || DEMO_MODE) return NextResponse.json({ error: "Scheduler unavailable." }, { status: 503 });
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    return NextResponse.json(await runMarketSchedule());
  } catch (error) {
    console.error("[market-scout] schedule failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "The scheduled market check did not complete." }, { status: 503 });
  }
}
