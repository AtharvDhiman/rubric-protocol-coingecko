import { z } from "./browser-zod";
import { compareMarketDecimals, MARKET_FRESHNESS_MS, MARKET_METRICS } from "./market-policy";
import { hashVerdictHex } from "./hash";

const checkSchema = z.object({
  index: z.number().int().nonnegative(),
  evidenceHash: z.string().regex(/^[a-f0-9]{64}$/),
  poolAddress: z.string().nullable(),
  retrievedAt: z.string().nullable(),
  lastTradeAt: z.string().nullable(),
  evaluatedAt: z.string().datetime().optional(),
  observed: z.string().nullable(),
  freshness: z.enum(["fresh", "missing", "stale"]),
  result: z.enum(["APPROVED", "REJECTED", "HOLD"]),
  policy: z.object({ metric: z.enum(MARKET_METRICS), threshold: z.string(), operator: z.enum([">=", ">", "<=", "<", "="]) }).nullable(),
}).passthrough();

type Replay = { status: "invalid" } | {
  index: number; evaluatedAt: string | null; mode: "comparison_and_freshness" | "comparison_only";
  evidenceHashMatches: boolean; result: "HOLD" | "APPROVED" | "REJECTED"; status: "matched" | "mismatch";
};

export function replayArchivedMarketChecks(published: unknown): Replay[] {
  if (!published || typeof published !== "object" || !("marketChecks" in published) ||
      !Array.isArray(published.marketChecks)) return [];
  return published.marketChecks.flatMap<Replay>((raw: unknown) => {
    const parsed = checkSchema.safeParse(raw);
    if (!parsed.success) return [{ status: "invalid" as const }];
    const { evidenceHash, ...body } = parsed.data;
    // Hash the original archived fields, including any additions by a future verifier.
    const original = { ...(raw as Record<string, unknown>) };
    delete original.evidenceHash;
    const matched = hashVerdictHex(original) === evidenceHash;
    const { index, evaluatedAt, policy, observed, retrievedAt, lastTradeAt, poolAddress } = body;
    const marketAgeLimit = policy?.metric === "volume24hUsd" ? 86_400_000 : 3_600_000;
    const now = evaluatedAt ? Date.parse(evaluatedAt) : null;
    const age = now !== null && retrievedAt ? now - Date.parse(retrievedAt) : Infinity;
    const marketAge = now !== null && lastTradeAt ? now - Date.parse(lastTradeAt) : Infinity;
    const freshness = now === null ? body.freshness : !lastTradeAt ? "missing"
      : age >= 0 && age <= MARKET_FRESHNESS_MS && marketAge >= 0 && marketAge <= marketAgeLimit ? "fresh" : "stale";
    const comparison = freshness === "fresh" && poolAddress && observed && policy
      ? compareMarketDecimals(observed, policy.threshold, policy.operator) : null;
    const result = comparison === null ? "HOLD" : comparison ? "APPROVED" : "REJECTED";
    return [{ index, evaluatedAt: evaluatedAt ?? null, mode: evaluatedAt ? "comparison_and_freshness" : "comparison_only",
      evidenceHashMatches: matched, result, status: matched && result === body.result && freshness === body.freshness ? "matched" as const : "mismatch" as const }];
  });
}
