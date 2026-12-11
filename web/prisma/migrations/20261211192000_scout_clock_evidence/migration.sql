ALTER TABLE "ScoutTick"
  ADD COLUMN "expectedAt" TIMESTAMP(3),
  ADD COLUMN "queuedAt" TIMESTAMP(3),
  ADD COLUMN "workflowRunId" TEXT,
  ADD COLUMN "workflowAttempt" INTEGER,
  ADD COLUMN "dispatchAttempts" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "completed" INTEGER,
  ADD COLUMN "deferred" INTEGER;
CREATE INDEX "ScoutTick_source_startedAt_idx" ON "ScoutTick"("source", "startedAt");
