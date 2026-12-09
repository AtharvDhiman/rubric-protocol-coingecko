BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "TaskState" AS ENUM ('PENDING', 'OPEN', 'SUBMITTED', 'SETTLED', 'REFUNDED', 'HELD');

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "onchainTaskId" BIGINT NOT NULL,
    "creatorAddress" TEXT NOT NULL,
    "workerAddress" TEXT,
    "title" TEXT NOT NULL,
    "clauses" TEXT[],
    "rubricHash" TEXT NOT NULL,
    "bountyAmount" BIGINT NOT NULL,
    "mint" TEXT NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "category" TEXT NOT NULL,
    "state" "TaskState" NOT NULL DEFAULT 'PENDING',
    "txCreate" TEXT,
    "txSubmit" TEXT,
    "txSettle" TEXT,
    "submissionContent" TEXT,
    "submissionHash" TEXT,
    "submittedAt" TIMESTAMP(3),
    "verdictJson" JSONB,
    "verdictReasoningHash" TEXT,
    "confidence" INTEGER,
    "heldReason" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Task_state_createdAt_idx" ON "Task"("state", "createdAt");

-- CreateIndex
CREATE INDEX "Task_workerAddress_idx" ON "Task"("workerAddress");

-- CreateIndex
CREATE UNIQUE INDEX "Task_creatorAddress_onchainTaskId_key" ON "Task"("creatorAddress", "onchainTaskId");

COMMIT;
