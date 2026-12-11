ALTER TABLE "ScoutNotification" ADD COLUMN "severity" TEXT, ADD COLUMN "details" JSONB;
CREATE TABLE "TelegramSubscription" (
  "wallet" TEXT PRIMARY KEY, "claimId" TEXT, "claimHash" TEXT UNIQUE, "claimExpiresAt" TIMESTAMP(3),
  "pendingChatId" TEXT, "chatId" TEXT, "enabledAt" TIMESTAMP(3), "lastAttemptAt" TIMESTAMP(3),
  "highOnly" BOOLEAN NOT NULL DEFAULT false, "cooldownMinutes" INTEGER NOT NULL DEFAULT 30,
  CHECK ("cooldownMinutes" BETWEEN 5 AND 1440)
);
CREATE TABLE "TelegramDelivery" (
  "notificationId" TEXT PRIMARY KEY REFERENCES "ScoutNotification"("id") ON DELETE CASCADE,
  "wallet" TEXT NOT NULL, "state" TEXT NOT NULL, "attempts" INTEGER NOT NULL,
  "nextAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL, "reason" TEXT
);
CREATE INDEX "TelegramDelivery_wallet_updatedAt_idx" ON "TelegramDelivery"("wallet","updatedAt");
