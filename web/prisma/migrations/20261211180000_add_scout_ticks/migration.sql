ALTER TABLE "MarketAgent" ADD COLUMN "intervalMinutes" INTEGER
  CHECK ("intervalMinutes" BETWEEN 15 AND 1440);

UPDATE "MarketAgent"
SET "intervalMinutes" = 120, "nextRunAt" = LEAST("nextRunAt", CURRENT_TIMESTAMP)
WHERE "id" = 'public-scout';

CREATE TABLE "ScoutTick" (
  "id" TEXT PRIMARY KEY,
  "source" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  "outcome" TEXT NOT NULL DEFAULT 'running',
  "due" INTEGER NOT NULL DEFAULT 0,
  "processed" INTEGER NOT NULL DEFAULT 0,
  "failed" INTEGER NOT NULL DEFAULT 0,
  "publicRunId" TEXT,
  "publicOutcome" TEXT
);
CREATE INDEX "ScoutTick_startedAt_idx" ON "ScoutTick"("startedAt");
