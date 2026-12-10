ALTER TABLE "MarketAgent" ADD COLUMN "notificationsEnabled" BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE "ScoutNotification" (
    "id" TEXT PRIMARY KEY,
    "wallet" TEXT NOT NULL,
    "eventKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "taskId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "readAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "ScoutNotification_wallet_eventKey_key" ON "ScoutNotification"("wallet", "eventKey");
CREATE INDEX "ScoutNotification_wallet_createdAt_idx" ON "ScoutNotification"("wallet", "createdAt");
