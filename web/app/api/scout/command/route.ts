import { NextResponse } from "next/server";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import { DEMO_MODE } from "@/lib/demo";
import { prisma } from "@/lib/db";
import { defaultScoutSettings } from "@/lib/market-scout";
import { scoutCommandMessage, signedCommandSchema } from "@/lib/scout-command";
import { coinGeckoRequest } from "@/lib/server/coingecko-client";
import { ensurePublicScout, PUBLIC_SCOUT, runMarketScout } from "@/lib/server/market-orchestrator";
import { isSolanaAddress } from "@/lib/server/market-pools";

export const runtime = "nodejs";
export const maxDuration = 120;
const reply = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  if (DEMO_MODE) return reply("Persistent monitoring requires a database.", 503);
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply("Origin does not match.", 403);
  const raw = await request.text();
  if (raw.length > 10_000) return reply("Request too large.", 413);
  let parsed;
  try { parsed = signedCommandSchema.safeParse(JSON.parse(raw)); } catch { return reply("Invalid JSON.", 400); }
  if (!parsed.success) return reply("Invalid market command.", 400);
  const { wallet, nonce, issuedAt, command, signature } = parsed.data;
  if (!isSolanaAddress(wallet) || Math.abs(Date.now() - Date.parse(issuedAt)) > 120_000) return reply("Sign a fresh request.", 401);
  try {
    if (!ed25519.verify(bs58.decode(signature), scoutCommandMessage(wallet, nonce, issuedAt, origin, command), new PublicKey(wallet).toBytes())) {
      return reply("Invalid wallet signature.", 401);
    }
  } catch { return reply("Invalid wallet signature.", 401); }
  if (command.action === "run_public" && wallet !== process.env.MARKET_OPERATOR_ADDRESS) return reply("Operator authorization required.", 403);
  if (command.action === "configure" && !command.config.watchlist.every(isSolanaAddress)) return reply("Enter valid Solana mint addresses.", 400);
  try {
    const accepted = await prisma.marketCommand.createMany({ data: { id: `${wallet}:${nonce}`, wallet, action: command.action }, skipDuplicates: true });
    if (!accepted.count) return reply("This authorization was already used.", 409);
    if (command.action === "read") {
      const [agent, notifications] = await Promise.all([prisma.marketAgent.findUnique({ where: { id: wallet }, include: {
        runs: { take: 8, orderBy: { startedAt: "desc" }, include: { snapshots: { take: 20 } } },
      } }), prisma.scoutNotification.findMany({ where: { wallet },
        orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 25,
        select: { id: true, kind: true, message: true, taskId: true, createdAt: true, readAt: true },
      })]);
      return NextResponse.json({ agent, notifications });
    }
    if (command.action === "acknowledge") {
      const readAt = new Date();
      const result = await prisma.scoutNotification.updateMany({ where: { id: command.notificationId, wallet, readAt: null }, data: { readAt } });
      return result.count ? NextResponse.json({ readAt }) : reply("An unread notification with this ID was not found.", 404);
    }
    if (command.action === "configure") {
      const data = { ...command.config, watchlist: [...new Set(command.config.watchlist)] };
      const existing = await prisma.marketAgent.findUnique({ where: { id: wallet } });
      const agent = await prisma.marketAgent.upsert({ where: { id: wallet },
        create: { id: wallet, ...data }, update: { ...data,
          ...(existing?.paused && !data.paused ? { nextRunAt: new Date() } : {}),
        } });
      return NextResponse.json({ agent });
    }
    if (command.action === "run_public") {
      const agent = await ensurePublicScout();
      const run = await runMarketScout(PUBLIC_SCOUT, true);
      const response = await coinGeckoRequest("/key", "entitlement").catch(() => null);
      const entry = response?.data as Record<string, unknown> | null | undefined;
      const entitlement = entry && Object.fromEntries(Object.entries(entry).filter(([key, value]) =>
        ["plan", "rate_limit_request_per_minute", "monthly_call_credit", "current_total_monthly_calls", "current_remaining_monthly_calls", "api_key_monthly_call_credit", "api_key_current_total_monthly_calls"].includes(key)
        && (typeof value === "string" || typeof value === "number")));
      return NextResponse.json({ run, agent: agent.id, entitlement });
    }
    await prisma.marketAgent.upsert({ where: { id: wallet }, update: {}, create: { id: wallet, watchlist: [], settings: defaultScoutSettings } });
    return NextResponse.json(await runMarketScout(wallet, true));
  } catch (error) {
    console.error("[market-scout] command failed", error instanceof Error ? error.name : "unknown");
    return reply("Market Scout could not complete the request.", 503);
  }
}
