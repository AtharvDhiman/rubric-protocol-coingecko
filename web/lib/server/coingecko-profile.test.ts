import { afterEach, expect, it, vi } from "vitest";
import { coinGeckoRequest, coinGeckoServiceProfile } from "./coingecko-client";

vi.mock("@/lib/db", () => ({ prisma: {} }));
const demoKey = "fixture-demo-key";
const proKey = "fixture-pro-key";
const token = "/onchain/networks/solana/tokens/So11111111111111111111111111111111111111112";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("uses only separately scoped Demo credentials and excludes settlement and premium capability", async () => {
  vi.stubEnv("COINGECKO_MODE","demo");
  vi.stubEnv("COINGECKO_API_KEY",proKey);
  vi.stubEnv("COINGECKO_DEMO_API_KEY",demoKey);
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ data: {} }));
  vi.stubGlobal("fetch", send);
  await expect(coinGeckoRequest(token, "token")).resolves.toMatchObject({ sourcePlan: "demo" });
  await expect(coinGeckoRequest(token, "settlement_token")).rejects.toMatchObject({ status: 403 });
  await expect(coinGeckoRequest(token + "/top_holders?holders=10", "holders")).rejects.toMatchObject({ status: 403 });
  expect(send).toHaveBeenCalledExactlyOnceWith("https://api.coingecko.com/api/v3" + token, expect.objectContaining({
    headers: { "x-cg-demo-api-key": demoKey, accept: "application/json" }, redirect: "error" }));
  expect(coinGeckoServiceProfile()).toMatchObject({ demo: true, conserve: true, premiumDisabled: true });
});

it("falls back on provider entitlement denial only for a documented Demo research path", async () => {
  vi.stubEnv("COINGECKO_MODE","pro");
  vi.stubEnv("COINGECKO_API_KEY",proKey);
  vi.stubEnv("COINGECKO_DEMO_API_KEY",demoKey);
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  vi.stubGlobal("fetch", send);
  await expect(coinGeckoRequest("/onchain/networks/solana/new_pools", "new_pools")).resolves.toMatchObject({ sourcePlan: "demo" });
  expect(send.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(["pro-api.coingecko.com", "api.coingecko.com"]);
});
