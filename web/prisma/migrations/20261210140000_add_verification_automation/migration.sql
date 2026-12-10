ALTER TABLE "Task" ADD COLUMN "backgroundAttemptedAt" TIMESTAMP(3);

CREATE TABLE "AutomationLease" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AutomationLease_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AutomationMonitor" (
    "id" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "verifierLevel" TEXT NOT NULL,
    "canSettle" BOOLEAN NOT NULL,
    "eligible" INTEGER NOT NULL,
    "attempted" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    CONSTRAINT "AutomationMonitor_pkey" PRIMARY KEY ("id")
);
