import { afterEach, expect, it, vi } from "vitest";
import { checkCoinGeckoDemoRest, coinGeckoRequest, coinGeckoServiceProfile } from "./coingecko-client";
import { readTokenEvidence } from "./research-evidence";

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

it("keeps cached Demo provenance after a transient Pro read failure", async () => {
  vi.stubEnv("COINGECKO_MODE", "pro");
  vi.stubEnv("COINGECKO_API_KEY", proKey);
  vi.stubEnv("COINGECKO_DEMO_API_KEY", demoKey);
  const send = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("fixture network error"))
    .mockResolvedValueOnce(Response.json({ data: [] }));
  vi.stubGlobal("fetch", send);
  const path = "/onchain/networks/solana/trending_pools";
  await expect(coinGeckoRequest(path, "trending_pools", 1_000)).resolves.toMatchObject({ sourcePlan: "demo", delivery: "fresh-rest" });
  await expect(coinGeckoRequest(path, "trending_pools", 1_000)).resolves.toMatchObject({ sourcePlan: "demo", delivery: "cached-rest" });
  expect(send.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(["pro-api.coingecko.com", "api.coingecko.com"]);
});

it("does not downgrade settlement, premium evidence or Pro rate-limited research", async () => {
  vi.stubEnv("COINGECKO_MODE", "pro");
  vi.stubEnv("COINGECKO_API_KEY", proKey);
  vi.stubEnv("COINGECKO_DEMO_API_KEY", demoKey);
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({}, { status: 503 }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({}, { status: 429, headers: { "retry-after": "10" } }));
  vi.stubGlobal("fetch", send);
  await expect(coinGeckoRequest(token, "settlement_token")).rejects.toMatchObject({ status: 503 });
  await expect(coinGeckoRequest(token + "/top_holders?holders=10", "holders")).rejects.toMatchObject({ status: 403 });
  await expect(coinGeckoRequest(token, "token")).rejects.toMatchObject({ status: 429, retryAfterMs: 10_000 });
  expect(send.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(Array(3).fill("pro-api.coingecko.com"));
});

it("builds a labeled pool chart with Demo and keeps unsupported holder data unavailable", async () => {
  vi.stubEnv("COINGECKO_MODE", "demo");
  vi.stubEnv("COINGECKO_DEMO_API_KEY", demoKey);
  const address = token.split("/").at(-1)!;
  const yesterday = Math.floor(Date.now() / 86_400_000) * 86_400 - 86_400;
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    data: { attributes: { ohlcv_list: [[yesterday, 1, 3, 1, 2, 500]] } },
  }));
  vi.stubGlobal("fetch", send);
  await expect(readTokenEvidence(address, { address, side: "quote" })).resolves.toMatchObject({
    history: {
      sourcePlan: "demo", poolAddress: address, days: [{ timestamp: yesterday, closeUsd: 2 }],
      endpoint: expect.stringMatching(/^https:\/\/api\.coingecko\.com\/api\/v3\/onchain\/networks\/solana\/pools\//),
    },
    holders: null,
  });
  expect(send).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("/ohlcv/day?limit=30&currency=usd&before_timestamp="),
    expect.objectContaining({ headers: { "x-cg-demo-api-key": demoKey, accept: "application/json" } }));
});

it("reports Demo reachability only after a scoped response returns the expected mint", async () => {
  vi.stubEnv("COINGECKO_API_KEY", proKey);
  vi.stubEnv("COINGECKO_DEMO_API_KEY", "");
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: { attributes: { address: "unexpected" } } }))
    .mockResolvedValueOnce(Response.json({ data: { attributes: { address: token.split("/").at(-1) } } }));
  vi.stubGlobal("fetch", send);
  await expect(checkCoinGeckoDemoRest()).resolves.toEqual({ status: "unconfigured" });
  vi.stubEnv("COINGECKO_DEMO_API_KEY", demoKey);
  await expect(checkCoinGeckoDemoRest()).resolves.toEqual({ status: "unavailable" });
  await expect(checkCoinGeckoDemoRest()).resolves.toMatchObject({ status: "observed", sourcePlan: "demo" });
  expect(send.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(["api.coingecko.com", "api.coingecko.com"]);
});
