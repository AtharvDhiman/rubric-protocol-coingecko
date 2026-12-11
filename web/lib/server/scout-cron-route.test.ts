import { afterEach, expect, it, vi } from "vitest";

const { run } = vi.hoisted(() => ({ run: vi.fn(async () => ({ status: "complete", runs: [] })) }));
vi.mock("@/lib/demo", () => ({ DEMO_MODE: false }));
vi.mock("@/lib/server/market-orchestrator", () => ({ runMarketSchedule: run }));
import { GET } from "@/app/api/cron/scout/route";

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
