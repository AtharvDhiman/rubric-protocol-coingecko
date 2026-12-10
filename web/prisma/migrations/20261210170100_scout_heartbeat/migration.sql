CREATE TABLE "ScoutHeartbeat" (
    "id" TEXT PRIMARY KEY,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "due" INTEGER NOT NULL DEFAULT 0,
    "runs" INTEGER NOT NULL DEFAULT 0
);
