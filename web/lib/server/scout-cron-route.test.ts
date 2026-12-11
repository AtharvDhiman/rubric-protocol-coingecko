import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";

const { run } = vi.hoisted(() => ({ run: vi.fn(async () => ({ status: "complete", runs: [] })) }));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/server/market-orchestrator", () => ({ runMarketSchedule: run }));
import { GET } from "@/app/api/cron/scout/route";
import { VERCEL_SCOUT_EXPRESSION, VERCEL_SCOUT_HOURS, VERCEL_SCOUT_NAME, VERCEL_SCOUT_PERIOD_MS } from "@/lib/scout-clock";

const url = "https://rubric-protocol-coingecko.vercel.app/api/cron/scout";
const cronHeaders = { "user-agent": "vercel-cron/1.0", "x-vercel-cron-schedule": "0 7 * * *" };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  run.mockClear();
});

it("requires the cron secret even when an incoming request uses Vercel's scheduled user agent", async () => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  expect((await GET(new Request(url, { headers: cronHeaders }))).status).toBe(401);
  expect(run).not.toHaveBeenCalled();
});

it("records the scheduled fallback under a stable UTC date and keeps other authenticated calls unattributed", async () => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T07:00:57Z"));
  const authorization = "Bearer test-cron-secret";
  expect((await GET(new Request(url, { headers: { authorization, ...cronHeaders } }))).status).toBe(200);
  expect((await GET(new Request(url, { headers: { authorization } }))).status).toBe(200);
  expect(run).toHaveBeenNthCalledWith(1, { id: "vercel:2026-12-11", source: "vercel-fallback", expectedAt: new Date("2026-12-11T07:00:00Z") });
  expect(run).toHaveBeenNthCalledWith(2, undefined);
});


it("keeps the deployed daily Vercel entries aligned with the attributed fallback windows", () => {
  const { crons, schedules } = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as {
    crons: { path: string; schedule: string }[];
    schedules: Record<string, { path: string; schedule: string; requestMethod: string }>;
  };
  expect(schedules[VERCEL_SCOUT_NAME]).toEqual({
    path: "/api/cron/scout", schedule: VERCEL_SCOUT_EXPRESSION, requestMethod: "GET",
  });
  expect(crons.filter(cron => cron.path === "/api/cron/scout").map(cron => cron.schedule))
    .toEqual(VERCEL_SCOUT_HOURS.map(hour => "0 " + hour + " * * *"));
  const hours = [...VERCEL_SCOUT_HOURS, VERCEL_SCOUT_HOURS[0] + 24];
  expect(hours.slice(1).map((hour, index) => (hour - hours[index]) * 3_600_000))
    .toEqual(VERCEL_SCOUT_HOURS.map(() => VERCEL_SCOUT_PERIOD_MS));
});

it("records stable, distinct slots and accepts the full Vercel Hobby hour", async () => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.useFakeTimers();
  const authorization = "Bearer test-cron-secret";
  vi.setSystemTime(new Date("2026-12-11T13:59:59Z"));
  const request = new Request(url, { headers: { authorization, ...cronHeaders, "x-vercel-cron-schedule": "0 13 * * *" } });
  await GET(request);
  await GET(request);
  vi.setSystemTime(new Date("2026-12-11T16:02:00Z"));
  await GET(new Request(url, { headers: { authorization, ...cronHeaders, "x-vercel-cron-schedule": "0 16 * * *" } }));
  expect(run.mock.calls).toEqual([
    [{ id: "vercel:2026-12-11T13", source: "vercel-fallback", expectedAt: new Date("2026-12-11T13:00:00Z") }],
    [{ id: "vercel:2026-12-11T13", source: "vercel-fallback", expectedAt: new Date("2026-12-11T13:00:00Z") }],
    [{ id: "vercel:2026-12-11T16", source: "vercel-fallback", expectedAt: new Date("2026-12-11T16:00:00Z") }],
  ]);
});

it("keeps mismatched and unconfigured schedules out of public clock evidence", async () => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.useFakeTimers();
  const authorization = "Bearer test-cron-secret";
  vi.setSystemTime(new Date("2026-12-11T13:04:00Z"));
  await GET(new Request(url, { headers: { authorization, ...cronHeaders } }));
  await GET(new Request(url, { headers: { authorization, ...cronHeaders, "x-vercel-cron-schedule": "0 13 * * *", "user-agent": "other" } }));
  vi.setSystemTime(new Date("2026-12-11T14:00:00Z"));
  await GET(new Request(url, { headers: { authorization, ...cronHeaders, "x-vercel-cron-schedule": "0 14 * * *" } }));
  expect(run.mock.calls).toEqual([[undefined], [undefined], [undefined]]);
});


const vercelScheduleHeaders = {
  "user-agent": "vercel-cron/1.0",
  "x-vercel-cron-schedule": VERCEL_SCOUT_EXPRESSION,
  "ce-specversion": "1.0",
  "ce-type": "com.vercel.schedule.v1beta",
  "ce-source": "/schedule/default/" + VERCEL_SCOUT_NAME,
  "ce-vssschedulename": VERCEL_SCOUT_NAME,
  "ce-vssnamespace": "default",
  "ce-vssschedulesource": "static",
  "ce-vssexpression": VERCEL_SCOUT_EXPRESSION,
  "ce-vssscheduledat": "2026-12-11T14:15:00.000Z",
  "ce-id": "schx_test123",
};

it("requires authorization and records the provider execution ID and exact clock window", async () => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:29:52Z"));
  expect((await GET(new Request(url, { headers: vercelScheduleHeaders }))).status).toBe(401);
  expect(run).not.toHaveBeenCalled();
  const request = new Request(url, { headers: { ...vercelScheduleHeaders, authorization: "Bearer test-cron-secret" } });
  expect((await GET(request)).status).toBe(200);
  expect((await GET(request)).status).toBe(200);
  const expected = {
    id: "vercel-schedule:schx_test123", source: "vercel-schedule", expectedAt: new Date("2026-12-11T14:15:00Z"),
  };
  expect(run.mock.calls).toEqual([[expected], [expected]]);
});

it.each([
  { "ce-vssschedulename": "unrelated" },
  { "ce-vssschedulesource": "dynamic" },
  { "ce-vssscheduledat": "2026-12-11T14:23:00.000Z" },
  { "ce-vssscheduledat": "2026-12-11T13:45:00.000Z" },
  { "ce-id": "bad id" },
])("rejects mismatched or off-window schedule metadata %j before dispatching", async changed => {
  vi.stubEnv("CRON_SECRET", "test-cron-secret");
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T14:29:52Z"));
  const headers = new Headers({ ...vercelScheduleHeaders, authorization: "Bearer test-cron-secret" });
  for (const [key, value] of Object.entries(changed)) headers.set(key, value);
  expect((await GET(new Request(url, { headers }))).status).toBe(400);
  expect(run).not.toHaveBeenCalled();
});
