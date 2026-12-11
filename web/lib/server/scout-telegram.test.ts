import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { drainTelegramDeliveries, receiveTelegramStart, sendTelegram, validTelegramWebhook } from "./scout-telegram";

const mock = vi.hoisted(() => ({ updateLink: vi.fn(), findLink: vi.fn(), findDelivery: vi.fn(),
  updateDelivery: vi.fn(), findNotice: vi.fn(), jobs: vi.fn(), locked: vi.fn(), release: vi.fn() }));
vi.mock("./automation-lease", () => ({
  acquireAutomationLease: mock.locked, releaseAutomationLease: mock.release,
}));
vi.mock("@/lib/db", () => ({ prisma: {
  telegramSubscription: { updateMany: mock.updateLink, findUnique: mock.findLink },
  telegramDelivery: { findUnique: mock.findDelivery, updateMany: mock.updateDelivery },
  scoutNotification: { findUnique: mock.findNotice },
  $queryRaw: mock.jobs,
} }));

const botToken = "123456789:isolated-fixture-bot-token-123456789";
const webhookSecret = "ThisIsOnlyAControlledFixtureWebhookSecret";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("TELEGRAM_BOT_TOKEN", botToken);
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", webhookSecret);
  vi.stubEnv("TELEGRAM_BOT_NAME", "RubricFixtureBot");
  mock.locked.mockResolvedValue("fixture-lease");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

it("authenticates the webhook and stores only a pending private-chat match", async () => {
  expect(validTelegramWebhook(null)).toBe(false);
  expect(validTelegramWebhook("wrong")).toBe(false);
  expect(validTelegramWebhook(webhookSecret)).toBe(true);
  const start = { message: { text: "/start " + "A".repeat(32), chat: { id: 123, type: "private" },
    from: { id: 123, is_bot: false } } };
  mock.updateLink.mockResolvedValue({ count: 1 });
  expect(await receiveTelegramStart({ message: { ...start.message, chat: { id: 123, type: "group" } } })).toBe(false);
  expect(await receiveTelegramStart(start)).toBe(true);
  expect(mock.updateLink).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: expect.objectContaining({ claimHash: expect.stringMatching(/^[a-f0-9]{64}$/), pendingChatId: null }),
    data: { pendingChatId: "123", claimHash: null },
  }));
});

it("distinguishes accepted, rejected, rate-limited and ambiguous outcomes", async () => {
  const fixture = vi.fn<typeof fetch>();
  fixture.mockResolvedValueOnce(Response.json({ ok: true, result: { message_id: 12 } }));
  fixture.mockResolvedValueOnce(Response.json({ parameters: { retry_after: 90 } }, { status: 429 }));
  fixture.mockResolvedValueOnce(Response.json({ ok: false }, { status: 403 }));
  fixture.mockRejectedValueOnce(new Error("ambiguous network failure"));
  await expect(sendTelegram(botToken, "123", "<plain text>", fixture)).resolves.toMatchObject({ state: "sent" });
  await expect(sendTelegram(botToken, "123", "alert", fixture)).resolves.toMatchObject({ state: "retry", delayMs: 90_000 });
  await expect(sendTelegram(botToken, "123", "alert", fixture)).resolves.toMatchObject({ state: "failed" });
  await expect(sendTelegram(botToken, "123", "alert", fixture)).resolves.toMatchObject({ state: "uncertain" });
  const firstRequest = fixture.mock.calls[0][1];
  expect(JSON.parse(String(firstRequest?.body))).toMatchObject({ chat_id: "123", text: "<plain text>" });
  expect(JSON.parse(String(firstRequest?.body))).not.toHaveProperty("parse_mode");
});

it("does not send to disconnected wallets or repeat an already-sent message", async () => {
  const outbound = vi.fn();
  vi.stubGlobal("fetch", outbound);
  mock.jobs.mockResolvedValue([{ id: "notice", wallet: "wallet" }]);
  mock.findNotice.mockResolvedValue({ createdAt: new Date(), kind: "market" });
  mock.findLink.mockResolvedValueOnce({ chatId: null });
  await drainTelegramDeliveries();
  mock.findLink.mockResolvedValueOnce({ chatId: "123", enabledAt: new Date(0), cooldownMinutes: 30 });
  mock.findDelivery.mockResolvedValueOnce({ state: "sent", attempts: 1 });
  await drainTelegramDeliveries();
  expect(outbound).not.toHaveBeenCalled();
});
