import type { RiskIndicator } from "./market-risk";

const minimumTrades = 20;
const sampleLimit = 300;
const threshold = 30;
const lookbackMs = 86_400_000;
const numericToken = /^\d{1,35}(?:\.\d{1,30})?$/;

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

export function repeatedTradeIndicator(input: {
  mint: string;
  source: string;
  observedAt: string;
  data?: unknown;
}): RiskIndicator {
  const previous = object(input.data)?.data;
  const rows = Array.isArray(previous) ? previous.slice(0, sampleLimit) : [];
  const observedAtMs = Date.parse(input.observedAt);
  const ids = new Set<string>();
  const counts = new Map<string, number>();
  let newestTrade = -Infinity;
  for (const row of rows) {
    const trade = object(row);
    const fields = object(trade?.attributes);
    if (trade?.type !== "trade" || typeof trade.id !== "string" || !trade.id.startsWith("solana_") ||
      trade.id.length > 240 || ids.has(trade.id) || !fields) continue;
    const hasFrom = fields.from_token_address === input.mint;
    const hasTo = fields.to_token_address === input.mint;
    if (hasFrom === hasTo || typeof fields.block_timestamp !== "string") continue;
    const time = Date.parse(fields.block_timestamp);
    if (!(time <= observedAtMs + 30_000 && time >= observedAtMs - lookbackMs)) continue;
    const raw = hasFrom ? fields.from_token_amount : fields.to_token_amount;
    if (typeof raw !== "string" || !numericToken.test(raw) || Number(raw) <= 0) continue;
    const [whole, decimals = ""] = raw.split(".");
    const key = (hasFrom ? "sell" : "buy") + ":" + whole.replace(/^0+(?=\d)/, "") + "." + decimals.replace(/0+$/, "");
    ids.add(trade.id);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    newestTrade = Math.max(newestTrade, time);
  }
  const value = ids.size >= minimumTrades && newestTrade >= observedAtMs - 60 * 60_000
    ? Math.max(...counts.values()) / ids.size * 100 : null;

  return { id: "repeated-trade-size", label: "Repeated trade size and direction", value, threshold, unit: "%",
    methodology: "Group unique trades in the selected pool by exact token amount and direction. Measure the largest group as a share of qualifying trades.",
    limitation: "Routing, fixed-order sizes and participation by multiple traders can create repeats. The provider sample is capped and this signal does not establish wash trading or ownership.",
    source: input.source, observedAt: input.observedAt, coverage: ids.size + " validated recent trades in one returned pool",
    severity: value === null ? "unavailable" : value >= threshold ? "elevated" : "observed" };
}
