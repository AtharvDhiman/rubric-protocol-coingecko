export type ScoutClock = "github-schedule" | "github-rerun" | "vercel-schedule" | "vercel-fallback" | "secondary-clock";

export type ScoutTrigger = {
  id: string;
  source: ScoutClock;
  expectedAt?: Date;
  queuedAt?: Date;
  workflowRunId?: string;
  workflowAttempt?: number;
};

const MINUTE_MS = 60_000;
export const SCOUT_CLOCK_MINUTES = [7, 22, 37, 52];
export const SCOUT_CLOCK_PERIOD_MS = 15 * MINUTE_MS;
export const VERCEL_SCOUT_NAME = "rubric-scout";
export const VERCEL_SCOUT_EXPRESSION = "15,45 * * * *";
export const VERCEL_SCHEDULE_PERIOD_MS = 30 * MINUTE_MS;
export const VERCEL_SCHEDULE_JITTER_MS = 15 * MINUTE_MS;
export const VERCEL_SCOUT_HOURS = [1, 4, 7, 10, 13, 16, 19, 22];
export const VERCEL_SCOUT_PERIOD_MS = 3 * 60 * MINUTE_MS;
export const VERCEL_SCOUT_WINDOW_MS = 60 * MINUTE_MS;

export function vercelScheduledScout(headers: Headers, now: Date): ScoutTrigger | undefined {
  const expectedAtHeader = headers.get("ce-vssscheduledat");
  const executionId = headers.get("ce-id");
  if (headers.get("user-agent") !== "vercel-cron/1.0" ||
      headers.get("ce-specversion") !== "1.0" || headers.get("ce-type") !== "com.vercel.schedule.v1beta" ||
      headers.get("ce-source") !== "/schedule/default/" + VERCEL_SCOUT_NAME ||
      headers.get("ce-vssschedulename") !== VERCEL_SCOUT_NAME ||
      headers.get("ce-vssnamespace") !== "default" || headers.get("ce-vssschedulesource") !== "static" ||
      headers.get("x-vercel-cron-schedule") !== VERCEL_SCOUT_EXPRESSION ||
      headers.get("ce-vssexpression") !== VERCEL_SCOUT_EXPRESSION ||
      !executionId || !/^[a-zA-Z0-9_-]{1,100}$/.test(executionId) ||
      !expectedAtHeader || !/^\d{4}-\d{2}-\d{2}T\d{2}:(15|45):00(?:\.000)?Z$/.test(expectedAtHeader)) return;
  const expectedAt = new Date(expectedAtHeader);
  if (!Number.isFinite(expectedAt.getTime()) || expectedAt.toISOString() !== expectedAtHeader.replace(/:00Z$/, ":00.000Z")) return;
  const delay = now.getTime() - expectedAt.getTime();
  if (!Number.isFinite(delay) || delay < 0 || delay > VERCEL_SCHEDULE_JITTER_MS + 2 * MINUTE_MS) return;
  return { id: "vercel-schedule:" + executionId, source: "vercel-schedule", expectedAt };
}

export function vercelScoutClock(userAgent: string | null, schedule: string | null, now: Date): ScoutTrigger | undefined {
  const hour = now.getUTCHours();
  if (userAgent !== "vercel-cron/1.0" || !VERCEL_SCOUT_HOURS.includes(hour) || schedule !== ("0 " + hour + " * * *")) return;
  const expectedAt = new Date(now);
  expectedAt.setUTCMinutes(0, 0, 0);
  const window = expectedAt.toISOString().slice(0, 13);
  // Keep the original daily ID to deduplicate replays of the existing 07:00 window.
  const id = "vercel:" + (hour === 7 ? window.slice(0, 10) : window);
  return { id, source: "vercel-fallback", expectedAt };
}

export function githubClockTimes(expression: string | null, submitted: string | null, issuedAt: number) {
  if (!submitted || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(submitted)) return {};
  const queuedAt = new Date(submitted);
  const queuedMs = queuedAt.getTime();
  const issuedMs = issuedAt * 1000;
  if (!Number.isFinite(queuedMs) || queuedMs > issuedMs + 90_000 || issuedMs - queuedMs > 24 * 60 * MINUTE_MS) return {};
  const match = expression?.match(/^(\d{1,2}) \* \* \* \*$/);
  const minute = Number(match?.[1]);
  if (!SCOUT_CLOCK_MINUTES.includes(minute)) return { queuedAt };

  const expectedAt = new Date(queuedMs);
  expectedAt.setUTCMinutes(minute, 0, 0);
  if (expectedAt > queuedAt) expectedAt.setUTCHours(expectedAt.getUTCHours() - 1);
  return { queuedAt, expectedAt };
}

export function clockHealth(
  last: { expectedAt?: Date | null; startedAt: Date } | null,
  now: Date,
  periodMs = SCOUT_CLOCK_PERIOD_MS,
  graceMs = periodMs * 2,
) {
  if (!last) return { state: "awaiting" as const, missed: null };
  const since = Math.max(0, now.getTime() - (last.expectedAt ?? last.startedAt).getTime());
  return {
    state: since >= graceMs + periodMs ? "overdue" as const : "observed" as const,
    missed: Math.max(0, Math.floor((since - graceMs) / periodMs)),
  };
}
