CREATE TABLE "MarketStreamHealth" (
  "id" TEXT PRIMARY KEY, "status" TEXT NOT NULL, "heartbeatAt" TIMESTAMP(3) NOT NULL,
  "lastProviderAt" TIMESTAMP(3), "subscriptions" INTEGER NOT NULL, "dropped" INTEGER NOT NULL
);
CREATE TABLE "MarketStreamEvent" (
  "id" TEXT PRIMARY KEY, "channel" TEXT NOT NULL, "subject" TEXT NOT NULL,
  "providerAt" TIMESTAMP(3) NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL, "evidence" JSONB NOT NULL
);
CREATE INDEX "MarketStreamEvent_receivedAt_idx" ON "MarketStreamEvent"("receivedAt");
