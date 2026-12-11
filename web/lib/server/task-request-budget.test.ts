import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { transaction, claim } = vi.hoisted(() => ({ transaction: vi.fn(), claim: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { $transaction: transaction } }));
import { checkTaskRequestBudget } from "./task-request-budget";

const request = new Request("https://rubric.example/api/tasks", {
  headers: { "x-vercel-forwarded-for": "192.0.2.7" },
});

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "configured-for-fixture");
  vi.stubEnv("VERCEL", "1");
  transaction.mockImplementation(callback => callback({ $queryRaw: claim }));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("reserves both global and client capacity with separate scoped limits", async () => {
  claim.mockResolvedValue([{ count: 1 }]);
  expect(await checkTaskRequestBudget(request, "confirm")).toBeNull();
  expect(claim).toHaveBeenNthCalledWith(1, expect.anything(), expect.stringMatching(/:confirm:global$/), 240);
  expect(claim).toHaveBeenNthCalledWith(2, expect.anything(), expect.stringMatching(/:confirm:[a-f0-9]{64}$/), 24);
});

it("fails closed when a budget is exhausted or its storage is unavailable", async () => {
  claim.mockResolvedValueOnce([{ count: 1 }]).mockResolvedValueOnce([]);
  const limited = await checkTaskRequestBudget(request, "verify");
  expect(limited?.status).toBe(429);
  expect(limited?.headers.get("Retry-After")).toBe("60");
  transaction.mockRejectedValueOnce(new Error("unavailable"));
  expect((await checkTaskRequestBudget(request, "verify"))?.status).toBe(503);
});
