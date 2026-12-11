import { NextResponse } from "next/server";
import { ed25519 } from "@noble/curves/ed25519.js";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import { DEMO_MODE } from "@/lib/demo";
import { prisma } from "@/lib/db";
import { defaultScoutSettings, MARKET_SCHEDULE_MS, type scoutConfigSchema } from "@/lib/market-scout";
import type { z } from "zod";
import { scoutCommandMessage, signedCommandSchema } from "@/lib/scout-command";
import { checkCoinGeckoDemoRest } from "@/lib/server/coingecko-client";
import { checkCoinGeckoWebSocket, coinGeckoAccountSummary } from "@/lib/server/coingecko-entitlements";
import { ensurePublicScout, PUBLIC_SCOUT, runMarketScout } from "@/lib/server/market-orchestrator";
import { isSolanaAddress } from "@/lib/server/market-pools";
import { acquireAutomationLease, releaseAutomationLease } from "@/lib/server/automation-lease";
import { changeTelegramSubscription, telegramPreferences } from "@/lib/server/scout-telegram";
import { readBoundedJson } from "@/lib/server/bounded-json";

export const runtime = "nodejs";
export const maxDuration = 120;
const reply = (error: string, status: number) => NextResponse.json({ error }, { status });

async function scoutState(wallet: string) {
  const [agent, notifications, telegram] = await Promise.all([
    prisma.marketAgent.findUnique({ where: { id: wallet }, include: {
      runs: { take: 8, orderBy: { startedAt: "desc" }, include: { snapshots: { take: 20 } } },
    } }),
    prisma.scoutNotification.findMany({ where: { wallet },
      orderBy: [{ readAt: { sort: "asc", nulls: "first" } }, { createdAt: "desc" }], take: 25,
      select: { id: true, kind: true, message: true, taskId: true, createdAt: true, readAt: true },
    }),
    telegramPreferences(wallet),
  ]);
  return { agent: agent ? { ...agent, expired: Boolean(agent.expiresAt && agent.expiresAt.getTime() <= Date.now()) } : null,
    notifications, telegram };
}

async function changeRule(wallet: string, config: z.infer<typeof scoutConfigSchema> | null) {
  const leaseId = "market-scout:" + wallet;
  const now = new Date();
  const expiresAt = config?.expiresAt ? new Date(config.expiresAt) : null;
  if (expiresAt && (expiresAt <= now || expiresAt.getTime() - now.getTime() > 90 * MARKET_SCHEDULE_MS)) {
    return reply("Choose an expiry within the next 90 days.", 400);
  }
  const token = await acquireAutomationLease(leaseId);
  if (!token) return reply("A watchlist run is in progress. Sign a fresh request once it finishes.", 409);
  try {
    if (!config) {
      const result = await prisma.marketAgent.updateMany({
        where: { id: wallet, archivedAt: null },
        data: { paused: true, archivedAt: now, expiresAt: null, watchlist: [], settings: defaultScoutSettings },
      });
      return result.count ? NextResponse.json(await scoutState(wallet)) : reply("There is no active watchlist to archive.", 404);
    }
    const { expiresAt: requestedExpiry, ...configuration } = config;
    const data = { ...configuration, watchlist: [...new Set(config.watchlist)],
      ...(requestedExpiry !== undefined ? { expiresAt } : {}), archivedAt: null };
    const existing = await prisma.marketAgent.findUnique({ where: { id: wallet } });
    const cadenceChanged = data.intervalMinutes !== undefined && data.intervalMinutes !== existing?.intervalMinutes ||
      data.intervalDays !== existing?.intervalDays;
    const resuming = existing?.paused || existing?.archivedAt || (existing?.expiresAt && existing.expiresAt <= now);
    const agent = await prisma.marketAgent.upsert({ where: { id: wallet },
      create: { id: wallet, ...data }, update: { ...data,
        ...(!data.paused && (resuming || cadenceChanged) ? { nextRunAt: now } : {}),
      } });
    return NextResponse.json({ agent: { ...agent, expired: Boolean(agent.expiresAt && agent.expiresAt <= now) } });
  } finally {
    await releaseAutomationLease(leaseId, token);
  }
}

export async function POST(request: Request) {
  if (DEMO_MODE) return reply("Persistent monitoring requires a database.", 503);
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return reply("Origin does not match.", 403);
  const body = await readBoundedJson(request, 10_000);
  if (!body.ok) return reply(body.status === 413 ? "Request too large." : "Invalid JSON.", body.status);
  const parsed = signedCommandSchema.safeParse(body.value);
  if (!parsed.success) return reply("Invalid market command.", 400);
  const { wallet, nonce, issuedAt, command, signature } = parsed.data;
  if (!isSolanaAddress(wallet) || Math.abs(Date.now() - Date.parse(issuedAt)) > 120_000) return reply("Sign a fresh request.", 401);
  try {
    if (!ed25519.verify(bs58.decode(signature), scoutCommandMessage(wallet, nonce, issuedAt, origin, command), new PublicKey(wallet).toBytes())) {
      return reply("Invalid wallet signature.", 401);
    }
  } catch { return reply("Invalid wallet signature.", 401); }
  if ((command.action === "run_public" || command.action === "check_provider") && wallet !== process.env.MARKET_OPERATOR_ADDRESS) {
    return reply("Operator authorization required.", 403);
  }
  if (command.action === "configure" && !command.config.watchlist.every(isSolanaAddress)) return reply("Enter valid Solana mint addresses.", 400);
  try {
    const accepted = await prisma.marketCommand.createMany({ data: { id: `${wallet}:${nonce}`, wallet, action: command.action }, skipDuplicates: true });
    if (!accepted.count) return reply("This authorization was already used.", 409);
    if (command.action === "read") return NextResponse.json(await scoutState(wallet));
    if (command.action === "acknowledge") {
      const readAt = new Date();
      const result = await prisma.scoutNotification.updateMany({ where: { id: command.notificationId, wallet, readAt: null }, data: { readAt } });
      return result.count ? NextResponse.json({ readAt }) : reply("An unread notification with this ID was not found.", 404);
    }
    if (command.action === "configure" || command.action === "archive") {
      return await changeRule(wallet, command.action === "configure" ? command.config : null);
    }
    if (command.action === "telegram_start" || command.action === "telegram_confirm" ||
        command.action === "telegram_preferences" || command.action === "telegram_disconnect") {
      const { status, ...result } = await changeTelegramSubscription(wallet, command);
      return NextResponse.json(result, { status });
    }
    if (command.action === "check_provider") {
      const [entitlement, webSocket, demoFallback] = await Promise.all([
        coinGeckoAccountSummary(), checkCoinGeckoWebSocket(), checkCoinGeckoDemoRest(),
      ]);
      return NextResponse.json({ entitlement, webSocket, demoFallback, checkedAt: new Date().toISOString() });
    }
    if (command.action === "run_public") {
      const agent = await ensurePublicScout();
      const run = await runMarketScout(PUBLIC_SCOUT, true);
      return NextResponse.json({ run, agent: agent.id, entitlement: await coinGeckoAccountSummary() });
    }
    await prisma.marketAgent.upsert({ where: { id: wallet }, update: {}, create: { id: wallet, watchlist: [], settings: defaultScoutSettings } });
    const run = await runMarketScout(wallet, true);
    return NextResponse.json({ ...run, ...await scoutState(wallet) });
  } catch (error) {
    console.error("[market-scout] command failed", error instanceof Error ? error.name : "unknown");
    return reply("Market Scout could not complete the request.", 503);
  }
}
