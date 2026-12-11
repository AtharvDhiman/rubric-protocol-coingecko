import "server-only";

import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { acquireAutomationLease, releaseAutomationLease } from "./automation-lease";

const minute = 60_000;
const digest = (value: string) => createHash("sha256").update(value).digest();
const url = "https://rubric-protocol-coingecko.vercel.app";
const authToken = (token: string | undefined) => token && /^\d+:[A-Za-z0-9_-]{20,100}$/.test(token) ? token : null;

function settings() {
  const token = authToken(process.env.TELEGRAM_BOT_TOKEN);
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const bot = process.env.TELEGRAM_BOT_NAME;
  return token && secret && /^[A-Za-z0-9_-]{32,128}$/.test(secret) && bot &&
    /^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(bot) ? { token, secret, bot } : null;
}

export async function telegramPreferences(wallet: string) {
  if (!settings()) return { available: false as const };
  const [link, deliveries] = await Promise.all([
    prisma.telegramSubscription.findUnique({ where: { wallet } }),
    prisma.telegramDelivery.findMany({ where: { wallet }, orderBy: { updatedAt: "desc" }, take: 8,
      select: { state: true, attempts: true, updatedAt: true, reason: true } }),
  ]);
  const pending = link?.pendingChatId && link.claimExpiresAt && link.claimExpiresAt.getTime() > Date.now();
  return { available: true as const, connected: Boolean(link?.chatId), pendingId: pending ? link?.claimId : null,
    highOnly: link?.highOnly ?? false, cooldownMinutes: link?.cooldownMinutes ?? 30, deliveries };
}

type TelegramCommand =
  | { action: "telegram_start" | "telegram_disconnect" }
  | { action: "telegram_confirm"; claimId: string }
  | { action: "telegram_preferences"; highOnly: boolean; cooldownMinutes: number };

export async function changeTelegramSubscription(wallet: string, command: TelegramCommand) {
  const config = settings();
  if (!config) return { status: 503, error: "Telegram delivery is unavailable." };
  const lease = "market-scout:telegram:" + wallet;
  const token = await acquireAutomationLease(lease);
  if (!token) return { status: 409, error: "Telegram delivery is busy. Sign a fresh request in a moment." };
  try {
    if (command.action === "telegram_start") {
      const code = randomBytes(24).toString("base64url");
      const challenge = { claimId: randomUUID(), claimHash: digest(code).toString("hex"),
        claimExpiresAt: new Date(Date.now() + 10 * minute), pendingChatId: null };
      await prisma.telegramSubscription.upsert({ where: { wallet }, create: { wallet, ...challenge }, update: challenge });
      return { status: 200, link: "https://t.me/" + config.bot + "?start=" + code, telegram: await telegramPreferences(wallet) };
    }
    if (command.action === "telegram_confirm") {
      const row = await prisma.telegramSubscription.findUnique({ where: { wallet } });
      const now = new Date();
      if (!row?.pendingChatId || row.claimId !== command.claimId || !row.claimExpiresAt || row.claimExpiresAt <= now) {
        return { status: 409, error: "Open the Telegram invite and start the bot before confirming this wallet." };
      }
      await prisma.telegramSubscription.update({ where: { wallet }, data: {
        chatId: row.pendingChatId, enabledAt: now, lastAttemptAt: null,
        claimId: null, claimHash: null, claimExpiresAt: null, pendingChatId: null,
      } });
    }
    if (command.action === "telegram_disconnect") {
      await prisma.telegramSubscription.updateMany({ where: { wallet }, data: {
        chatId: null, enabledAt: null, claimId: null, claimHash: null, claimExpiresAt: null, pendingChatId: null,
      } });
    }
    if (command.action === "telegram_preferences") {
      const values = { highOnly: command.highOnly, cooldownMinutes: command.cooldownMinutes };
      await prisma.telegramSubscription.upsert({ where: { wallet }, create: { wallet, ...values }, update: values });
    }
    return { status: 200, telegram: await telegramPreferences(wallet) };
  } finally {
    await releaseAutomationLease(lease, token);
  }
}

const updateSchema = z.object({
  message: z.object({
    text: z.string().max(128),
    chat: z.object({ type: z.literal("private"), id: z.number().int().positive() }),
    from: z.object({ id: z.number().int().positive(), is_bot: z.literal(false) }),
  }),
});

export function validTelegramWebhook(header: string | null) {
  const config = settings();
  return Boolean(config && header && header.length <= 128 && timingSafeEqual(digest(header), digest(config.secret)));
}

export async function receiveTelegramStart(body: unknown) {
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return false;
  const { text, chat, from } = parsed.data.message;
  const code = /^\/start ([A-Za-z0-9_-]{32})$/.exec(text)?.[1];
  if (!code || chat.id !== from.id) return false;
  const matched = await prisma.telegramSubscription.updateMany({
    where: { claimHash: digest(code).toString("hex"), claimExpiresAt: { gt: new Date() }, pendingChatId: null },
    data: { pendingChatId: String(chat.id), claimHash: null },
  });
  return matched.count === 1;
}

export async function sendTelegram(token: string, chatId: string, text: string, send = fetch) {
  if (!authToken(token) || !/^\d{1,16}$/.test(chatId)) return { state: "failed", reason: "BAD_CONFIGURATION" } as const;
  try {
    const response = await send("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" }, redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(5_000),
      body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 3000), link_preview_options: { is_disabled: true } }),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body?.ok === true && Number.isSafeInteger(body.result?.message_id)) return { state: "sent", reason: null } as const;
    if (response.status === 429) {
      const after = Number(body?.parameters?.retry_after);
      return { state: "retry", reason: "RATE_LIMIT", delayMs: Number.isFinite(after) ? Math.max(minute, Math.min(after * 1000, 86_400_000)) : minute } as const;
    }
    if (response.status >= 400 && response.status < 500) return { state: "failed", reason: "REJECTED_" + response.status } as const;
    return { state: "uncertain", reason: "NO_PROVIDER_RECEIPT" } as const;
  } catch {
    return { state: "uncertain", reason: "NO_PROVIDER_RECEIPT" } as const;
  }
}

const metadata = z.object({ name: z.string(), mint: z.string(), source: z.string(), observedAt: z.string(),
  value: z.number().nullable(), threshold: z.number().nullable(), unit: z.string().nullable() });

export async function drainTelegramDeliveries() {
  const config = settings();
  if (!config) return;
  const now = new Date();
  await prisma.telegramDelivery.updateMany({
    where: { state: "sending", updatedAt: { lt: new Date(now.getTime() - 6 * minute) } },
    data: { state: "uncertain", reason: "INTERRUPTED_SEND" },
  });
  const jobs = await prisma.$queryRaw<{ id: string; wallet: string }[]>`
    SELECT id, wallet FROM (
    SELECT DISTINCT ON (n.wallet) n.id, n.wallet, n."createdAt" FROM "ScoutNotification" n
    JOIN "TelegramSubscription" s ON s.wallet = n.wallet AND s."chatId" IS NOT NULL
    LEFT JOIN "TelegramDelivery" d ON d."notificationId" = n.id
    WHERE n."createdAt" >= s."enabledAt" AND n."createdAt" >= ${new Date(now.getTime() - 48 * 60 * minute)}
      AND (NOT s."highOnly" OR n.severity = 'high' OR n.kind IN ('scout', 'verifier'))
      AND (s."lastAttemptAt" IS NULL OR s."lastAttemptAt" + s."cooldownMinutes" * INTERVAL '1 minute' <= ${now})
      AND (d.state IS NULL OR (d.state = 'retry' AND d."nextAt" <= ${now}))
    ORDER BY n.wallet, n."createdAt", n.id
    ) eligible ORDER BY "createdAt", id LIMIT 4
  `;
  await Promise.allSettled(jobs.map(async job => {
    const lease = "market-scout:telegram:" + job.wallet;
    const key = await acquireAutomationLease(lease);
    if (!key) return;
    try {
      const [subscription, notice, old] = await Promise.all([
        prisma.telegramSubscription.findUnique({ where: { wallet: job.wallet } }),
        prisma.scoutNotification.findUnique({ where: { id: job.id } }),
        prisma.telegramDelivery.findUnique({ where: { notificationId: job.id } }),
      ]);
      if (!notice || !subscription?.chatId || !subscription.enabledAt ||
        notice.createdAt < subscription.enabledAt ||
        (subscription.highOnly && notice.severity !== "high" && !["scout", "verifier"].includes(notice.kind)) ||
        (subscription.lastAttemptAt && now.getTime() - subscription.lastAttemptAt.getTime() < subscription.cooldownMinutes * minute) ||
        (old && (old.state !== "retry" || !old.nextAt || old.nextAt > now))) return;
      const attempts = (old?.attempts ?? 0) + 1;
      await prisma.$transaction([
        prisma.telegramDelivery.upsert({ where: { notificationId: job.id },
          create: { notificationId: job.id, wallet: job.wallet, state: "sending", attempts },
          update: { state: "sending", attempts, reason: null, nextAt: null } }),
        prisma.telegramSubscription.update({ where: { wallet: job.wallet }, data: { lastAttemptAt: now } }),
      ]);
      const info = metadata.safeParse(notice.details).data;
      const target = notice.taskId ? url + "/task/" + encodeURIComponent(notice.taskId) : url + "/agents#monitoring-controls";
      const message = [notice.message,
        ...(info ? [info.name + " · " + info.mint,
          "Observed " + (info.value ?? "unavailable") + " " + (info.unit ?? "") + " · Threshold " + (info.threshold ?? "not set"),
          info.observedAt, "CoinGecko API · " + info.source] : [notice.createdAt.toISOString()]),
        "Rubric evidence · " + target].join("\n");
      const outcome = await sendTelegram(config.token, subscription.chatId, message);
      const retry = outcome.state === "retry" && attempts < 3;
      await prisma.telegramDelivery.update({ where: { notificationId: job.id }, data: {
        state: retry ? "retry" : outcome.state === "retry" ? "failed" : outcome.state,
        reason: outcome.reason,
        nextAt: outcome.state === "retry" && retry ? new Date(Date.now() + outcome.delayMs) : null,
      } });
    } finally {
      await releaseAutomationLease(lease, key);
    }
  }));
}
