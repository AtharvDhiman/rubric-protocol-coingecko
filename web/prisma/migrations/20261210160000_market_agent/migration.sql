CREATE TABLE "CoinGeckoUsage" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "count" INTEGER NOT NULL
);

CREATE TABLE "MarketAgent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "watchlist" TEXT[] NOT NULL,
    "settings" JSONB NOT NULL,
    "intervalDays" INTEGER NOT NULL DEFAULT 1,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastRunAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "MarketAgent_paused_nextRunAt_idx" ON "MarketAgent"("paused", "nextRunAt");

CREATE TABLE "MarketRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "agentId" TEXT NOT NULL REFERENCES "MarketAgent"("id") ON DELETE RESTRICT,
    "slot" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "retryAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "report" JSONB,
    CONSTRAINT "MarketRun_agentId_slot_key" UNIQUE ("agentId", "slot")
);
CREATE INDEX "MarketRun_status_retryAt_idx" ON "MarketRun"("status", "retryAt");
CREATE INDEX "MarketRun_agentId_startedAt_idx" ON "MarketRun"("agentId", "startedAt");

CREATE TABLE "MarketSnapshot" (
    "runId" TEXT NOT NULL REFERENCES "MarketRun"("id") ON DELETE RESTRICT,
    "network" TEXT NOT NULL,
    "mint" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "evidence" JSONB NOT NULL,
    "risk" INTEGER,
    "alerts" TEXT[] NOT NULL,
    CONSTRAINT "MarketSnapshot_pkey" PRIMARY KEY ("runId", "network", "mint")
);
CREATE INDEX "MarketSnapshot_network_mint_observedAt_idx" ON "MarketSnapshot"("network", "mint", "observedAt");

CREATE TABLE "MarketCommand" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "wallet" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
