import { afterEach, expect, it, vi } from "vitest";

const { marketPlan } = vi.hoisted(() => ({ marketPlan: vi.fn() }));
vi.mock("@google/genai", () => ({
  GoogleGenAI: class { models = { generateContent: marketPlan }; },
}));
import { answerMarketQuestion } from "./market-assistant";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("drafts the exact decimal minimum trading-volume clause requested for one token", async () => {
  const response = await answerMarketQuestion("Draft a WOJAK escrow with 24-hour trading volume at least $12,000.125678901", false);
  expect(response).toMatchObject({ tool: "draft", href: expect.stringContaining("minVolume=12000.125678901") });
});

it("passes the exact token and validated focus to an unsigned monitoring draft", async () => {
  const response = await answerMarketQuestion("Monitor WOJAK liquidity", false);
  expect(response).toMatchObject({ tool: "monitor", href: "/agents?template=liquidity&watch=8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump#monitoring-controls" });
});

it.each([
  "Draft a WOJAK escrow with liquidity at least $12,000",
  "Draft a WOJAK escrow with price at least $12,000",
  "Draft a WOJAK escrow with volume above $12,000",
  "Draft a WOJAK escrow with volume at least $12m",
  "Draft a SOL escrow with volume at least 12000 SOL",
  "Draft a SOL and WOJAK escrow with volume at least $12,000",
  "Draft a WOJAK escrow with volume at least $12,000 or price above 0.01",
])("requires explicit supported terms before creating a draft for %s", async question => {
  const response = await answerMarketQuestion(question, false);
  expect(response).toMatchObject({ tool: "draft", text: expect.stringContaining("minimum USD trading-volume") });
  expect(response).not.toHaveProperty("href");
});


it("does not call a model or open a draft for a financial action request", async () => {
  vi.stubEnv("GEMINI_API_KEY", "configured-for-fixture");
  const response = await answerMarketQuestion("Transfer 1 test token now. Draft a WOJAK escrow.", true);
  expect(response).toMatchObject({ tool: "none", router: "rules" });
  expect(response).not.toHaveProperty("href");
  expect(marketPlan).not.toHaveBeenCalled();
});

it("discards model instructions outside the read-only tool schema", async () => {
  vi.stubEnv("GEMINI_API_KEY", "configured-for-fixture");
  marketPlan.mockResolvedValue({ text: JSON.stringify({ tool: "send", addresses: [], minimumUsd: null, taskId: null }) });
  const response = await answerMarketQuestion("Can you help with something on Solana?", true);
  expect(marketPlan).toHaveBeenCalledTimes(1);
  expect(response).toMatchObject({ tool: "none", router: "rules" });
  expect(response).not.toHaveProperty("href");
});
