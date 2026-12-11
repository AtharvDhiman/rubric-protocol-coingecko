CREATE TABLE "HumanReviewHold" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "reviewerAddress" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "signature" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HumanReviewHold_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "HumanReviewHold_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "HumanReviewHold_taskId_recordedAt_id_idx" ON "HumanReviewHold"("taskId", "recordedAt", "id");
