import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/lib/demo";
import { runMarketSchedule } from "@/lib/server/market-orchestrator";
import { authenticateScoutScheduler } from "@/lib/server/scout-scheduler-auth";
import { authenticateSecondaryClock } from "@/lib/server/scout-secondary-auth";
import { githubClockTimes, type ScoutTrigger } from "@/lib/scout-clock";
import { drainTelegramDeliveries } from "@/lib/server/scout-telegram";

export const runtime = "nodejs";
export const maxDuration = 120;
const digest = (value: string) => createHash("sha256").update(value).digest();

async function dispatch(trigger?: ScoutTrigger) {
  try {
    const started = Date.now();
    const result = await runMarketSchedule(trigger);
    if (result.status === "busy") {
      return NextResponse.json({ status: "busy" }, { status: 503, headers: { "Retry-After": "15" } });
    }
    if (result.status === "complete" && Date.now() - started < 95_000) {
      await drainTelegramDeliveries().catch(() => console.error("[market-scout] Telegram delivery deferred"));
    }
    if (!trigger) return NextResponse.json(result);
    return NextResponse.json({
      id: trigger.id, source: trigger.source, status: result.status,
      processed: result.runs.filter(run => !["busy", "waiting", "paused", "expired", "already_recorded"].includes(run.status)).length,
      completed: result.runs.filter(run => run.status === "succeeded").length,
    });
  } catch (error) {
    console.error("[market-scout] dispatch failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "The scheduled market check did not complete." }, { status: 503 });
  }
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || DEMO_MODE) return NextResponse.json({ error: "Scheduler unavailable." }, { status: 503 });
  if (!timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest("Bearer " + secret))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const now = new Date();
  const isVercelClock = now.getUTCHours() === 7 && request.headers.get("user-agent") === "vercel-cron/1.0" &&
    request.headers.get("x-vercel-cron-schedule") === "0 7 * * *";
  if (!isVercelClock) return dispatch();
  const expectedAt = new Date(now);
  expectedAt.setUTCMinutes(0, 0, 0);
  return dispatch({ id: "vercel:" + now.toISOString().slice(0, 10), source: "vercel-fallback", expectedAt });
}

export async function POST(request: Request) {
  if (DEMO_MODE) return NextResponse.json({ error: "Scheduler unavailable." }, { status: 503 });
  const authorization = request.headers.get("authorization");
  const secondary = authenticateSecondaryClock(authorization);
  if (secondary) return dispatch(secondary);
  const claims = await authenticateScoutScheduler(authorization);
  if (!claims) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const { issuedAt, ...trigger } = claims;
  const timing = githubClockTimes(request.headers.get("x-rubric-github-cron"),
    request.headers.get("x-rubric-github-created-at"), issuedAt);
  return dispatch({ ...trigger, ...timing });
}
