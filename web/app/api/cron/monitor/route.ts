import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { DEMO_MODE } from "@/lib/demo";
import { runBackgroundMonitor } from "@/lib/server/background-monitor";

export const runtime = "nodejs";
export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || DEMO_MODE) {
    return NextResponse.json({ error: "Background monitoring is unavailable." }, { status: 503 });
  }
  const authorization = request.headers.get("authorization") ?? "";
  if (!timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runBackgroundMonitor();
    return NextResponse.json(result ?? { status: "already_running" });
  } catch (error) {
    console.error("[monitor] run failed:", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "The monitor could not complete this run." }, { status: 503 });
  }
}
