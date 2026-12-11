import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ market: vi.fn(), authorities: vi.fn(), evidence: vi.fn() }));
vi.mock("./coingecko-client", () => ({ coinGeckoRequest: mocks.market }));
vi.mock("./research-mint", () => ({ readMintAuthorities: mocks.authorities }));
vi.mock("./research-evidence", () => ({ readTokenEvidence: mocks.evidence }));
import { GET } from "@/app/api/research/route";
import { observeWatchedMint } from "./market-pools";

const mint = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const pool = "FDrY5i5kuadZ1ik8gPS26qjj9Rw9mpufXMegGC2HNSP7";
const unrelated = "2RX1ZogEMsjv1YjMF3m5U1DN7gVCtSLaQHs27F17ECve";
const token = {
  id: `solana_${mint}`, attributes: { address: mint, name: "Wojak", volume_usd: { h24: "123" } },
  relationships: { top_pools: { data: [{ id: `solana_${pool}` }] } },
};
const provider = (data: unknown, included?: unknown) =>
  ({ data: { data, included }, retrievedAt: "2026-12-11T00:00:00Z", endpoint: "https://pro-api.coingecko.com/" });

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it.each([{ ...token, id: `solana_${pool}` }, { ...token, attributes: { address: pool } }])(
  "withholds research when the provider token identity does not match",
  async result => {
    vi.stubEnv("COINGECKO_API_KEY", "test");
    mocks.market.mockResolvedValue(provider(result));
    const response = await GET(new Request(`https://example.test/api/research?mint=${mint}`));
    expect(response.status).toBe(502);
    expect(mocks.evidence).not.toHaveBeenCalled();
  },
);

it("uses the related watchlist pool regardless of included record order", async () => {
  mocks.authorities.mockResolvedValue(null);
  mocks.market.mockResolvedValue(provider(token, [
    { id: `solana_${unrelated}`, type: "pool", attributes: { address: unrelated } },
    { id: `solana_${pool}`, type: "pool", attributes: { address: pool } },
  ]));
  await expect(observeWatchedMint(mint)).resolves.toMatchObject({ mint, pool });
});

it("rejects a related pool id whose included address differs", async () => {
  mocks.market.mockResolvedValue(provider(token, [
    { id: `solana_${pool}`, type: "pool", attributes: { address: unrelated } },
  ]));
  await expect(observeWatchedMint(mint)).rejects.toThrow("No verified pool");
});
