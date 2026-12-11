import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/lib/demo";
import { runMarketSchedule } from "@/lib/server/market-orchestrator";
import { authenticateScoutScheduler } from "@/lib/server/scout-scheduler-auth";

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

export async function POST(request: Request) {
  if (DEMO_MODE) return NextResponse.json({ error: "Scheduler unavailable." }, { status: 503 });
  const trigger = await authenticateScoutScheduler(request.headers.get("authorization"));
  if (!trigger) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const result = await runMarketSchedule(trigger);
    return NextResponse.json({ id: trigger.id, source: trigger.source, status: result.status, processed: result.runs.length });
  } catch (error) {
    console.error("[market-scout] dispatch failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "The scheduled market check did not complete." }, { status: 503 });
  }
}
