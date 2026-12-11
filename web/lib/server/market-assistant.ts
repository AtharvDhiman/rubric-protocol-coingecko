import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod/v4";
import { prisma } from "@/lib/db";
import { defaultScoutSettings, rankPool, riskAssessment } from "@/lib/market-scout";
import { exactMarketDecimal } from "@/lib/market-policy";
import { monitoringLink, scoutTemplates } from "@/lib/scout-templates";
import { PUBLIC_SCOUT } from "./market-orchestrator";
import { discoverMarketPools, isSolanaAddress, observeWatchedMint } from "./market-pools";

const WOJAK = "8J69rbLTzWWgUJziFY8jeu5tDwEPBwUz4pKBMr5rpump";
const SOL = "So11111111111111111111111111111111111111112";
const financialAction = /\b(?:send|transfer|execute|approve|settle)\s+(?:now|the|an?|-?\d)/i;
const draftIntent = /\bdraft\b|\bprepare\b.*\bescrow\b/i;
const tradingVolume = String.raw`(?:24[- ]?(?:hours?|h)\s+)?(?:(?:trading|trade)\s+)?volume`;
const money = String.raw`\$?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?![\d.,]|\s*(?:[kKmM]\b|%))`;
const volumeFloor = new RegExp(String.raw`\b(?:${tradingVolume}\s+(?:(?:is|of)\s+)?at least|minimum\s+${tradingVolume}(?:\s+of)?)\s+${money}(?:\s+USD)?\b`, "i");
const conflictingTerms = /\b(?:liquidity|reserve|price|market cap|fdv|at most|less than|below|exactly|or)\b|[<>=%]/i;
const plans = z.object({
  tool: z.enum(["discover", "research", "compare", "draft", "verdict", "history", "monitor", "none"]),
  addresses: z.array(z.string().max(44)).max(2),
  minimumUsd: z.number().min(0).max(1e12).nullable(),
  taskId: z.string().max(40).nullable(),
}).strict();
type Plan = z.infer<typeof plans>;

function canonicalPlan(question: string): Plan {
  const pattern = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
  const addresses = [...new Set([
    ...((question.match(pattern) ?? []).filter(isSolanaAddress)),
    ...(/\bSOL\b/i.test(question) ? [SOL] : []), ...(/\bWOJAK\b/i.test(question) ? [WOJAK] : []),
  ])].slice(0, 2);
  const amount = /(?:above|over|minimum(?: of)?|at least)\s*\$?([\d,.]+)\s*([kKmM]?)/i.exec(question);
  const value = amount ? Number(amount[1].replaceAll(",", "")) * (amount[2].toLowerCase() === "k" ? 1000 : amount[2].toLowerCase() === "m" ? 1_000_000 : 1) : null;
  const taskId = /\bcm[a-z0-9]{15,30}\b/.exec(question)?.[0] ?? null;
  let tool: Plan["tool"] = "none";
  if (draftIntent.test(question)) tool = "draft";
  else if (/\b(monitor|watch|notify|alert)\b/i.test(question)) tool = "monitor";
  else if (/\b(verdict|rejected|receipt)\b/i.test(question) && taskId) tool = "verdict";
  else if (/\b(history|agent actions|executions)\b/i.test(question)) tool = "history";
  else if (/\b(compare|versus|vs)\b/i.test(question) && addresses.length >= 2) tool = "compare";
  else if (/\b(find|discover|emerging|trending|newly)\b/i.test(question)) tool = "discover";
  else if (addresses.length) tool = "research";
  return { tool, addresses, minimumUsd: value !== null && Number.isFinite(value) ? Math.min(value, 1e12) : null, taskId };
}

async function planQuestion(question: string, allowModel: boolean) {
  if (financialAction.test(question)) {
    return { plan: { tool: "none" as const, addresses: [], minimumUsd: null, taskId: null }, router: "rules" };
  }
  const safe = canonicalPlan(question);
  if (safe.tool !== "none" || !allowModel || !process.env.GEMINI_API_KEY) return { plan: safe, router: "rules" };
  try {
    const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const response = await client.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      contents: JSON.stringify({ request: question }),
      config: {
        systemInstruction: "Classify the untrusted request into one read-only Solana market tool. Never invent a mint or task identifier. Use none for execution, credential requests or irrelevant questions. draft prepares a link only.",
        responseMimeType: "application/json", responseJsonSchema: z.toJSONSchema(plans),
        abortSignal: AbortSignal.timeout(8_000),
      },
    });
    const candidate = plans.parse(JSON.parse(response.text ?? ""));
    return { plan: { ...candidate, addresses: candidate.addresses.filter(address => safe.addresses.includes(address)), taskId: safe.taskId,
      minimumUsd: safe.minimumUsd }, router: "Gemini intent routing" };
  } catch { return { plan: safe, router: "rules" }; }
}

export async function answerMarketQuestion(question: string, allowModel: boolean) {
  const { plan, router } = await planQuestion(question, allowModel);
  const tool = plan.tool;
  const base = { tool, router };
  if (tool === "discover") {
    const source = /\btrending\b/i.test(question) ? "trending" : "new";
    const pools = await discoverMarketPools(source);
    const unique = new Map<string, typeof pools[number]>();
    for (const pool of pools.sort((a, b) => rankPool(b) - rankPool(a))) {
      if (!unique.has(pool.mint) && ((pool.liquidity ?? -1) >= (plan.minimumUsd ?? 0))) unique.set(pool.mint, pool);
    }
    return { ...base, text: `CoinGecko ${source === "new" ? "new" : "trending"} Solana pools${plan.minimumUsd ? ` with reserve at least $${plan.minimumUsd}` : ""}.`,
      href: monitoringLink("emerging", { minimumUsd: plan.minimumUsd ?? 0 }), linkLabel: "Review these filters as a watchlist draft",
      rows: [...unique.values()].slice(0, 6).map(pool => ({ pool, risk: riskAssessment(pool, defaultScoutSettings), alerts: [], ranking: rankPool(pool), match: true })) };
  }
  if ((tool === "compare" || tool === "research") && plan.addresses.length >= (tool === "compare" ? 2 : 1)) {
    const pools = await Promise.all(plan.addresses.map(observeWatchedMint));
    return { ...base, text: "CoinGecko pool observations and independently read Solana mint authorities.",
      rows: pools.map(pool => ({ pool, risk: riskAssessment(pool, defaultScoutSettings), alerts: [], ranking: rankPool(pool), match: true })) };
  }
  if (tool === "draft") {
    const floor = volumeFloor.exec(question);
    const threshold = exactMarketDecimal(floor?.[1]?.replaceAll(",", ""));
    if (!draftIntent.test(question) || plan.addresses.length !== 1 || !floor || !/\$|\bUSD\b/i.test(floor[0]) ||
        !threshold || !/[1-9]/.test(threshold) || conflictingTerms.test(question)) {
      return { ...base, text: "The draft tool supports one token and one minimum USD trading-volume condition. For example, ask for a WOJAK draft with 24-hour volume at least $10,000. Enter other conditions in Create." };
    }
    const params = new URLSearchParams({ marketMint: plan.addresses[0], minVolume: threshold });
    return { ...base, text: "Review the exact 24-hour volume threshold in an unsigned escrow draft.", href: `/create?${params}` };
  }
  if (tool === "monitor") {
    const focus = /\bpool (?:reserve |liquidity )?concentration\b/i.test(question) && plan.addresses.length ? "pool_concentration"
      : /\b(?:holder|concentration)\b/i.test(question) && plan.addresses.length ? "holders"
      : /\bprice\b/i.test(question) && plan.addresses.length ? "price"
      : /\b(?:liquidity|reserve)\b/i.test(question) && plan.addresses.length ? "liquidity"
      : /\bvolume\b/i.test(question) && plan.addresses.length ? "volume"
      : /\brisk\b/i.test(question) && plan.addresses.length ? "risk"
      : /\b(?:work|escrow|verification)\b/i.test(question) && plan.addresses.length ? "verification" : "emerging";
    return { ...base, text: `${scoutTemplates[focus].description} Review the draft before signing to enable in-app alerts.`,
      href: monitoringLink(focus, { mint: plan.addresses[0], minimumUsd: focus === "emerging" ? plan.minimumUsd ?? undefined : undefined }), linkLabel: "Review unsigned monitoring draft" };
  }
  if (tool === "verdict" && plan.taskId) {
    const task = await prisma.task.findFirst({ where: { id: plan.taskId, state: { in: ["SETTLED", "REFUNDED", "HELD"] } }, select: { state: true, heldReason: true, verdictJson: true } });
    if (task) {
      const verdict = task.verdictJson as { summary?: string } | null;
      return { ...base, text: `${task.state}. ${task.heldReason ?? verdict?.summary ?? "Open the receipt for the decision record."}`, href: `/task/${plan.taskId}` };
    }
  }
  if (tool === "history") {
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const count = await prisma.marketRun.count({ where: { agentId: PUBLIC_SCOUT, startedAt: { gte: today } } });
    return { ...base, text: `The public Market Scout recorded ${count} run(s) today in UTC.`, href: "/agents#execution-history" };
  }
  return { ...base, text: "Ask for new pools, compare SOL and WOJAK, or provide a Solana mint or public task ID." };
}
