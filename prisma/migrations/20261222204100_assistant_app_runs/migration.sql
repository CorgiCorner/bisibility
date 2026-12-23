CREATE TABLE "assistant_app_runs" (
    "runId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "authTime" TIMESTAMP(3) NOT NULL,
    "authorizationCodeId" TEXT,
    "scopes" TEXT[],
    "context" JSONB,
    "userMessageId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'queued',
    "phase" INTEGER NOT NULL DEFAULT 1,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "probeAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    CONSTRAINT "assistant_app_runs_pkey" PRIMARY KEY ("runId"),
    CONSTRAINT "assistant_app_runs_state_check" CHECK ("state" IN ('queued', 'running', 'waiting', 'done'))
);

CREATE INDEX "assistant_app_runs_state_probeAt_idx" ON "assistant_app_runs"("state", "probeAt");

CREATE TABLE "assistant_run_events" (
    "runId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assistant_run_events_pkey" PRIMARY KEY ("runId", "seq")
);

CREATE INDEX "assistant_run_events_createdAt_idx" ON "assistant_run_events"("createdAt");

ALTER TABLE "assistant_app_runs" ADD CONSTRAINT "assistant_app_runs_runId_fkey" FOREIGN KEY ("runId") REFERENCES "assistant_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assistant_run_events" ADD CONSTRAINT "assistant_run_events_runId_fkey" FOREIGN KEY ("runId") REFERENCES "assistant_app_runs"("runId") ON DELETE CASCADE ON UPDATE CASCADE;
