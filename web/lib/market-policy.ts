import { hashVerdictHex } from "./hash";

export const MARKET_FRESHNESS_MS = 120_000;
export const MARKET_METRICS = ["volume24hUsd", "priceUsd", "marketCapUsd", "fdvUsd", "liquidityUsd"] as const;
export type MarketMetric = typeof MARKET_METRICS[number];
type Operator = ">=" | ">" | "<=" | "<" | "=";

const mint = "[1-9A-HJ-NP-Za-km-z]{32,44}";
const decimal = "(?:0|[1-9][0-9]{0,23})(?:\\.[0-9]{1,96})?";
const machine = new RegExp(`^COINGECKO_TOKEN:(${mint}) POLICY_V1 (${MARKET_METRICS.join("|")}) (>=|<=|>|<|=) (${decimal}) USD$`);
const legacy = new RegExp(`^COINGECKO_TOKEN:(${mint}) (?:Pass only if the live CoinGecko )?24-hour volume(?: at verification)? is at least (${decimal}) USD\\.?$`, "i");
const numeric = new RegExp(`^${decimal}$`);

export function exactMarketDecimal(value: unknown) {
  return typeof value === "string" && numeric.test(value) ? value : null;
}

export function compareMarketDecimals(observed: string, threshold: string, operator: Operator) {
  if (!exactMarketDecimal(observed) || !exactMarketDecimal(threshold)) return null;
  const fixed = (value: string) => {
    const [whole, fraction = ""] = value.split(".");
    return BigInt(whole + fraction.padEnd(96, "0"));
  };
  const a = fixed(observed);
  const b = fixed(threshold);
  switch (operator) {
    case ">=": return a >= b;
    case ">": return a > b;
    case "<=": return a <= b;
    case "<": return a < b;
    case "=": return a === b;
  }
}

export function parseSealedMarketClause(clause: string) {
  const structured = machine.exec(clause.trim());
  const compatible = structured ? null : legacy.exec(clause.trim());
  const fields = structured
    ? { mint: structured[1], version: 1, metric: structured[2] as MarketMetric, operator: structured[3] as Operator, threshold: structured[4] }
    : compatible
      ? { mint: compatible[1], version: 0, metric: "volume24hUsd" as const, operator: ">=" as const, threshold: compatible[2] }
      : null;
  if (!fields) return null;
  return { ...fields, id: hashVerdictHex({ network: "solana", ...fields, currency: "USD" }) };
}

export type MarketObservation = {
  address: string;
  fetchedAt: string;
  endpoint: string;
  sourceUrl: string;
  poolAddress: string | null;
  lastTradeAt: string | null;
  tradeEvidence?: { endpoint: string; tradeId: string | null };
  decimals: Record<MarketMetric, string | null>;
};

export function evaluateMarketClauses(clauses: string[], observations: MarketObservation[], now = Date.now()) {
  return clauses.flatMap((clause, index) => {
    if (!clause.includes("COINGECKO_TOKEN:")) return [];
    const policy = parseSealedMarketClause(clause);
    const source = policy && observations.find(item => item.address === policy.mint);
    const age = source ? now - Date.parse(source.fetchedAt) : Infinity;
    const marketAge = source?.lastTradeAt ? now - Date.parse(source.lastTradeAt) : Infinity;
    const maxMarketAge = policy?.metric === "volume24hUsd" ? 86_400_000 : 3_600_000;
    const freshness = !source?.lastTradeAt ? "missing" :
      age >= 0 && age <= MARKET_FRESHNESS_MS && marketAge >= 0 && marketAge <= maxMarketAge ? "fresh" : "stale";
    const observed = policy && source ? source.decimals[policy.metric] : null;
    const passed = policy && freshness === "fresh" && observed && source?.poolAddress
      ? compareMarketDecimals(observed, policy.threshold, policy.operator) : null;
    const result = {
      index,
      network: "solana",
      policy,
      mint: policy?.mint ?? null,
      source: "CoinGecko Onchain API",
      endpoint: source ? source.endpoint : null,
      sourceUrl: source ? source.sourceUrl : null,
      poolAddress: source ? source.poolAddress : null,
      retrievedAt: source ? source.fetchedAt : null,
      evaluatedAt: new Date(now).toISOString(),
      lastTradeAt: source ? source.lastTradeAt : null,
      tradeEvidence: source ? source.tradeEvidence ?? null : null,
      observed,
      currency: "USD",
      freshness,
      result: passed === null ? "HOLD" : passed ? "APPROVED" : "REJECTED",
      reason: !policy ? "The sealed market clause cannot be evaluated as a numeric policy."
        : freshness !== "fresh" ? "A recent CoinGecko observation is unavailable."
        : !source?.poolAddress ? "CoinGecko did not identify a relevant pool for the token."
        : passed === null ? "CoinGecko did not supply an exact value for the sealed metric."
        : `${observed} ${policy.operator} ${policy.threshold} USD ${passed ? "passes" : "fails"} the sealed comparison.`,
    } as const;
    return [{ ...result, evidenceHash: hashVerdictHex(result) }];
  });
}

export type MarketCheck = ReturnType<typeof evaluateMarketClauses>[number];

export function marketReviewAgrees(checks: MarketCheck[], clauses: { index: number; passed: boolean }[]) {
  return checks.every(check => check.result !== "HOLD" &&
    clauses.find(clause => clause.index === check.index)?.passed === (check.result === "APPROVED"));
}
