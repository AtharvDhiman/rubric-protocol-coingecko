CREATE TABLE "SettlementAttempt" (
    "signature" TEXT PRIMARY KEY,
    "taskId" TEXT NOT NULL REFERENCES "Task"("id") ON DELETE RESTRICT,
    "lastValidBlockHeight" INTEGER NOT NULL,
    "reasoningHash" TEXT NOT NULL,
    "published" JSONB NOT NULL,
    "approved" BOOLEAN NOT NULL,
    "confidence" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "SettlementAttempt_pending_task" ON "SettlementAttempt"("taskId") WHERE "status" = 'pending';
CREATE INDEX "SettlementAttempt_status_checkedAt_idx" ON "SettlementAttempt"("status", "checkedAt");
