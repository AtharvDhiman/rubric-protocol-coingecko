/**
 * POST /api/tasks/[id]/verify, with the database, the chain and the judge mocked.
 *
 * This route had no route-level tests. It has changed twice (the verifier preflight,
 * then operational holds), and what it must never do is exactly what a unit test of a
 * helper cannot see: spend judge quota it cannot settle, settle a task the chain has
 * already decided, or record a hold on the work when the fault was ours.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/server/settlement-attempt", async importActual => {
  const actual = await importActual<typeof import("@/lib/server/settlement-attempt")>();
  return { ...actual, reconcileSettlementAttempt: vi.fn(async () => ({ status: "none" })) };
});

const mocks = vi.hoisted(() => {
  process.env.DATABASE_URL = "postgresql://test/test";
  return {
    findUnique: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    fetchTask: vi.fn(),
    sendVerdict: vi.fn(),
    health: vi.fn(),
    runVerdict: vi.fn(),
    acquireLease: vi.fn(),
    checkTaskRequestBudget: vi.fn(),
  };
});

vi.mock("@/lib/db", () => ({
  prisma: {
    task: { findUnique: mocks.findUnique, update: mocks.update, updateMany: mocks.updateMany },
    $transaction: (execute: (tx: unknown) => unknown) => execute({
      task: { update: mocks.update }, settlementAttempt: { updateMany: vi.fn() }, scoutNotification: { createMany: vi.fn() },
    }),
  },
  serializeBigInts: (v: unknown) =>
    JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))),
}));
vi.mock("@/lib/server/task-request-budget", () => ({ checkTaskRequestBudget: mocks.checkTaskRequestBudget }));
vi.mock("@/lib/server/program", () => ({ fetchTask: mocks.fetchTask, sendVerdict: mocks.sendVerdict }));
vi.mock("@/lib/server/verifier-health", () => ({ getVerifierHealth: mocks.health }));
vi.mock("@/lib/server/automation-lease", () => ({
  acquireAutomationLease: mocks.acquireLease,
  releaseAutomationLease: async () => {},
}));
vi.mock("@/lib/verifier", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/verifier")>()),
  runVerdict: mocks.runVerdict,
}));

import { POST } from "@/app/api/tasks/[id]/verify/route";
import { hashRubricHex, hashVerdict } from "@/lib/hash";
import { isOperationalHold } from "@/lib/holds";
import { SAMPLE_CREATORS } from "@/lib/sample-data";
import { CLAUSES, ctx, makeOnChain, makeTask, postRequest } from "./route-test-kit";

let task = makeTask({ state: "SUBMITTED", heldReason: null });

const published = (over: Record<string, unknown> = {}) => ({
  outcome: "approved",
  approved: true,
  confidence: 95,
  clauses: [
    { index: 0, passed: true, reason: "It says blue." },
    { index: 1, passed: true, reason: "It says green." },
  ],
  summary: "Both satisfied.",
  model: "gemini-2.5-flash",
  rubricTitle: "Two clauses",
  clauseCount: 2,
  ...over,
});

const approvedVerdict = () => ({
  outcome: "approved",
  approved: true,
  confidence: 95,
  clauses: published().clauses,
  summary: "Both satisfied.",
  model: "gemini-2.5-flash",
  published: published(),
});

const call = () => POST(postRequest({}, "/api/tasks/task1/verify"), ctx());

beforeEach(() => {
  vi.resetAllMocks();
  task = makeTask({ state: "SUBMITTED", heldReason: null });
  mocks.findUnique.mockImplementation(async () => task);
  mocks.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...task, ...data }));
  mocks.fetchTask.mockResolvedValue(makeOnChain());
  mocks.sendVerdict.mockResolvedValue("SIGNATURE");
  mocks.health.mockResolvedValue({ canSettle: true, ok: true, level: "ok", message: "fine" });
  mocks.runVerdict.mockResolvedValue(approvedVerdict());
  mocks.acquireLease.mockResolvedValue("lease-token");
  mocks.checkTaskRequestBudget.mockResolvedValue(null);
});

describe("before any judging", () => {
  it("does not acquire a lease or judge a rate-limited request", async () => {
    mocks.checkTaskRequestBudget.mockResolvedValue(Response.json({ error: "Rate limited." }, { status: 429 }));
    expect((await call()).status).toBe(429);
    expect(mocks.acquireLease).not.toHaveBeenCalled();
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("does not start a second verification for a leased task", async () => {
    mocks.acquireLease.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("VERIFICATION_IN_PROGRESS");
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("404s for a task that does not exist, and judges nothing", async () => {
    mocks.findUnique.mockResolvedValue(null);
    expect((await call()).status).toBe(404);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("refuses a task that is already decided, and judges nothing", async () => {
    task = makeTask({ state: "SETTLED" });
    expect((await call()).status).toBe(409);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("refuses a task with no submission", async () => {
    task = makeTask({ state: "SUBMITTED", submissionContent: null });
    expect((await call()).status).toBe(409);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("if the chain says it is already decided, reconciles the row and judges nothing", async () => {
    mocks.fetchTask.mockResolvedValue(makeOnChain({ state: "refunded" }));
    expect((await call()).status).toBe(409);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { state: "REFUNDED" } }));
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("keeps the database eligible until a confirmed terminal observation finalizes", async () => {
    mocks.fetchTask.mockResolvedValueOnce(makeOnChain({ state: "refunded" }))
      .mockResolvedValueOnce(makeOnChain());
    const result = await call();
    expect(result.status).toBe(409);
    expect(await result.json()).toMatchObject({ code: "SETTLEMENT_PENDING" });
    expect(mocks.fetchTask).toHaveBeenLastCalledWith(expect.anything(), task.onchainTaskId, "finalized");
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });

  it.each([{ submissionHashHex: null }, { worker: null }])(
    "holds when a submitted account lacks required commitment or worker data (%j)",
    async patch => {
      mocks.fetchTask.mockResolvedValue(makeOnChain(patch));
      expect((await call()).status).toBe(409);
      expect(mocks.runVerdict).not.toHaveBeenCalled();
      expect(mocks.sendVerdict).not.toHaveBeenCalled();
    },
  );

  it("refuses to judge clauses that are not the sealed ones, and holds the task", async () => {
    task = makeTask({ state: "SUBMITTED", clauses: [...CLAUSES.slice(0, 1), "rewritten"] });
    expect((await call()).status).toBe(409);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ state: "HELD" }) }));
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("refuses to judge a submission the worker did not commit to", async () => {
    task = makeTask({ state: "SUBMITTED", submissionContent: "not what was committed" });
    expect((await call()).status).toBe(409);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });

  it("holds a mismatched task even when the verifier cannot settle: the mismatch is a fact about the task", async () => {
    mocks.health.mockResolvedValue({ canSettle: false, ok: false, level: "empty", message: "empty" });
    task = makeTask({ state: "SUBMITTED", submissionContent: "not what was committed" });
    await call();
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ state: "HELD" }) }));
  });
});

describe("a sample row on mainnet", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does not exist: nothing is read from the chain, nothing is judged, nothing is paid", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "mainnet-beta");
    task = makeTask({ id: "demo-seed-42", state: "SUBMITTED" });
    const res = await call();
    expect(res.status).toBe(404);
    expect(mocks.fetchTask).not.toHaveBeenCalled();
    expect(mocks.runVerdict).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("includes the legacy seed rows that have an ordinary generated id", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "mainnet-beta");
    task = makeTask({ id: "cmgenerated", state: "SUBMITTED", creatorAddress: SAMPLE_CREATORS[1] });
    expect((await call()).status).toBe(404);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("fails closed on a typo'd cluster name", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "mainnet");
    task = makeTask({ id: "demo-seed-42", state: "SUBMITTED" });
    expect((await call()).status).toBe(404);
  });

  it("is judged normally off mainnet, where samples are labelled and wanted", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "devnet");
    task = makeTask({ id: "demo-seed-42", state: "SUBMITTED" });
    expect((await call()).status).toBe(200);
  });

  it("a REAL row on mainnet is unaffected", async () => {
    vi.stubEnv("NEXT_PUBLIC_SOLANA_CLUSTER", "mainnet-beta");
    task = makeTask({ state: "SUBMITTED", heldReason: null });
    expect((await call()).status).toBe(200);
  });
});

describe("the verifier preflight", () => {
  beforeEach(() => {
    mocks.health.mockResolvedValue({ canSettle: false, ok: false, level: "empty", message: "wallet empty" });
  });

  it("does not spend judge quota it could not settle", async () => {
    const res = await call();
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("VERIFIER_UNAVAILABLE");
    expect(mocks.runVerdict).not.toHaveBeenCalled();
  });

  it("leaves the task EXACTLY as it was: nothing is written, so it is not mistaken for a hold on the work", async () => {
    await call();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });
});

describe("when the judge rules", () => {
  it("approves and settles: the worker is paid and the verdict is stored", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(mocks.sendVerdict.mock.calls[0][0].approved).toBe(true);
    const data = mocks.update.mock.calls.at(-1)![0].data;
    expect(data.state).toBe("SETTLED");
    expect(data.verdictJson.outcome).toBe("approved");
    expect(data.verdictJson).not.toHaveProperty("marketEvidence");
    expect(data.txSettle).toBe("SIGNATURE");
    expect(data.heldReason).toBeNull();
  });

  it("rejects and refunds", async () => {
    mocks.runVerdict.mockResolvedValue({
      ...approvedVerdict(),
      outcome: "rejected",
      approved: false,
      published: published({ outcome: "rejected", approved: false }),
    });
    await call();
    expect(mocks.sendVerdict.mock.calls[0][0].approved).toBe(false);
    expect(mocks.update.mock.calls.at(-1)![0].data.state).toBe("REFUNDED");
  });
});

describe("CoinGecko-backed clauses", () => {
  const mint = "So11111111111111111111111111111111111111112";
  const marketResponse = (volume = "20500.03", tradedAt: number | null = Date.now() - 10_000) => Response.json({
    data: { id: `solana_${mint}`, attributes: { address: mint, price_usd: "1.234567891",
      volume_usd: { h24: volume }, market_cap_usd: "", last_trade_timestamp: tradedAt === null ? undefined : String(Math.floor(tradedAt / 1000)) },
    relationships: { top_pools: { data: [{ id: `solana_${mint}` }] } } },
  });

  beforeEach(() => {
    const clauses = [`COINGECKO_TOKEN:${mint} 24-hour volume is at least 20000 USD.`, CLAUSES[1]];
    task = makeTask({ state: "SUBMITTED", heldReason: null, clauses });
    mocks.fetchTask.mockResolvedValue(makeOnChain({
      rubricHashHex: hashRubricHex({ title: task.title, clauses }),
    }));
    vi.stubEnv("COINGECKO_API_KEY", "test-key");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("publishes the exact snapshot given to the judge and commits it with the verdict", async () => {
    const fetchMarket = vi.fn().mockResolvedValue(marketResponse());
    vi.stubGlobal("fetch", fetchMarket);

    const response = await call();
    expect(response.status).toBe(200);
    const { verdict } = await response.json();
    expect(verdict.marketEvidence).toEqual([expect.objectContaining({
      address: mint,
      priceUsd: 1.234567891,
      marketCapUsd: null,
      fdvUsd: null,
      volume24hUsd: 20500.03,
      fetchedAt: expect.any(String),
      sourceUrl: `https://www.geckoterminal.com/solana/tokens/${mint}`,
    })]);
    expect(verdict.marketChecks).toEqual([expect.objectContaining({ result: "APPROVED", observed: "20500.03", evidenceHash: expect.any(String) })]);
    expect(mocks.runVerdict.mock.calls[0][2].marketContext).toContain("24-hour volume (USD): $20500.03");
    expect(mocks.runVerdict).toHaveBeenCalledTimes(2);
    expect(mocks.runVerdict.mock.calls[1][2]).toEqual({
      marketContext: mocks.runVerdict.mock.calls[0][2].marketContext,
      role: "market-auditor",
    });
    expect(verdict.agentReview).toMatchObject({
      agreement: "agreed",
      agents: [{ role: "judge", outcome: "approved" }, { role: "market-auditor", outcome: "approved" }],
    });
    expect(mocks.sendVerdict.mock.calls[0][0].reasoningHash).toEqual(hashVerdict(verdict));
    expect(mocks.update.mock.calls.at(-1)![0].data.verdictJson).toEqual(verdict);
    expect(fetchMarket).toHaveBeenCalledTimes(1);
  });

  it("keeps escrow locked when both agents reject on different clauses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(marketResponse()));
    for (const failedIndex of [0, 1]) {
      const clauses = published().clauses.map((clause) => ({ ...clause, passed: clause.index !== failedIndex }));
      const rejection = { outcome: "rejected", approved: false, clauses };
      mocks.runVerdict.mockResolvedValueOnce({
        ...approvedVerdict(), ...rejection, published: published(rejection),
      });
    }

    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      outcome: "needs_manual_review", verdict: { agentReview: { agreement: "disagreed" } },
    });
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    expect(isOperationalHold(mocks.update.mock.calls.at(-1)![0].data.heldReason)).toBe(false);
  });

  it("keeps an auditor outage retryable when the primary agent reached a verdict", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(marketResponse()));
    const outage = { outcome: "needs_manual_review", approved: false, clauses: [], confidence: 0 };
    mocks.runVerdict.mockResolvedValueOnce(approvedVerdict()).mockResolvedValueOnce({
      ...approvedVerdict(), ...outage, published: published(outage), holdKind: "operational",
    });
    const response = await call();
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("JUDGE_UNAVAILABLE");
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    const data = mocks.update.mock.calls.at(-1)![0].data;
    expect(isOperationalHold(data.heldReason)).toBe(true);
    expect(data).not.toHaveProperty("verdictJson");
  });

  it("blocks settlement when both agents disagree with the same deterministic comparison", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(marketResponse("100")));
    expect(await (await call()).json()).toMatchObject({ outcome: "needs_manual_review",
      verdict: { marketChecks: [expect.objectContaining({ result: "REJECTED" })] } });
    expect(mocks.runVerdict).toHaveBeenCalledTimes(2);
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });

  it("holds stale provider trades before asking either agent", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(marketResponse("20500.03", Date.now() - 120_000_000)));
    expect(await (await call()).json()).toMatchObject({ outcome: "needs_manual_review",
      verdict: { marketChecks: [expect.objectContaining({ result: "HOLD", freshness: "stale" })] } });
    expect(mocks.runVerdict).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });

  it("holds malformed CoinGecko identity and preserves the escrow", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: { id: "unexpected-token" } })));
    expect((await call()).status).toBe(503);
    expect(mocks.runVerdict).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
  });

  it("uses a trade involving the sealed mint when the token endpoint omits the timestamp", async () => {
    const time = new Date(Date.now() - 10_000).toISOString();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(marketResponse("20500.03", null)).mockResolvedValueOnce(Response.json({
      data: [
        { type: "trade", id: "solana_unrelated", attributes: { block_timestamp: new Date().toISOString(), from_token_address: "other", to_token_address: "else" } },
        { type: "trade", id: "solana_matching", attributes: { block_timestamp: time, from_token_address: "other", to_token_address: mint } },
      ],
    })));
    expect(await (await call()).json()).toMatchObject({ outcome: "approved",
      verdict: { marketChecks: [expect.objectContaining({ lastTradeAt: time, tradeEvidence: expect.objectContaining({ tradeId: "solana_matching" }) })] } });
    expect(mocks.sendVerdict).toHaveBeenCalledTimes(1);
  });

  it.each([429, 503])("keeps provider error %s retryable without running the judge", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status })));

    const response = await call();
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("MARKET_EVIDENCE_UNAVAILABLE");
    expect(mocks.runVerdict).not.toHaveBeenCalled();
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: task.id, state: "SUBMITTED" },
      data: { state: "HELD", heldReason: expect.stringContaining("CoinGecko evidence is unavailable") },
    });
  });
});

describe("when the judge holds", () => {
  const judgementHold = () => ({
    outcome: "needs_manual_review",
    approved: false,
    confidence: 54,
    clauses: [],
    summary: "Unsure.",
    heldReason: "Confidence 54 is below the 70 threshold required to settle automatically.",
    holdKind: "judgement",
    model: "gemini-2.5-flash",
    published: published({ outcome: "needs_manual_review", approved: false, confidence: 54 }),
  });

  it("a JUDGEMENT hold stores its verdict and its reason, and settles nothing", async () => {
    mocks.runVerdict.mockResolvedValue(judgementHold());
    const res = await call();
    expect(res.status).toBe(200);
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    const data = mocks.update.mock.calls.at(-1)![0].data;
    expect(data.state).toBe("HELD");
    expect(data.verdictJson).toBeDefined();
    expect(data.confidence).toBe(54);
    expect(isOperationalHold(data.heldReason)).toBe(false);
  });

  it("an OUTAGE hold is operational and stores NO ruling: no verdict, no confidence, no decision time", async () => {
    mocks.runVerdict.mockResolvedValue({
      ...judgementHold(),
      confidence: 0,
      holdKind: "operational",
      heldReason: "The judge service is out of API quota, so this submission was not ruled on and nothing has been decided.",
    });
    const res = await call();
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("JUDGE_UNAVAILABLE");
    expect(mocks.sendVerdict).not.toHaveBeenCalled();
    const data = mocks.update.mock.calls.at(-1)![0].data;
    expect(data.state).toBe("HELD");
    expect(isOperationalHold(data.heldReason)).toBe(true);
    expect(data).not.toHaveProperty("verdictJson");
    expect(data).not.toHaveProperty("confidence");
    expect(data).not.toHaveProperty("decidedAt");
  });
});

describe("when settlement fails", () => {
  beforeEach(() => {
    mocks.sendVerdict.mockRejectedValue(new Error("rpc: https://secret-rpc.example/?key=SECRET"));
  });

  it("holds the task for an OPERATIONAL reason and stores no ruling", async () => {
    const res = await call();
    expect(res.status).toBe(502);
    expect((await res.json()).code).toBe("SETTLEMENT_FAILED");
    const data = mocks.update.mock.calls.at(-1)![0].data;
    expect(data.state).toBe("HELD");
    expect(isOperationalHold(data.heldReason)).toBe(true);
    expect(data).not.toHaveProperty("verdictJson");
    expect(data).not.toHaveProperty("decidedAt");
  });

  it("never leaks the underlying error", async () => {
    const res = await call();
    expect(JSON.stringify(await res.json())).not.toMatch(/SECRET|secret-rpc/);
  });

  it("says why when the wallet is the cause", async () => {
    mocks.health
      .mockResolvedValueOnce({ canSettle: true, ok: true, level: "ok", message: "fine" }) // the preflight
      .mockResolvedValueOnce({ canSettle: false, ok: false, level: "empty", message: "The verifier wallet is empty." });
    await call();
    expect(mocks.update.mock.calls.at(-1)![0].data.heldReason).toMatch(/verifier wallet is empty/);
  });

  it("but if the chain has ALREADY decided it, reconciles instead of recording a false hold", async () => {
    mocks.fetchTask
      .mockResolvedValueOnce(makeOnChain())
      .mockResolvedValueOnce(makeOnChain({ state: "settled" }));
    const res = await call();
    expect(res.status).toBe(409);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ data: { state: "SETTLED" } }));
    const holds = mocks.update.mock.calls.filter(([a]) => a.data.state === "HELD");
    expect(holds).toHaveLength(0);
  });
});
