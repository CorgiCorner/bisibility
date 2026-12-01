ALTER TABLE "site_audit_runs" ADD COLUMN "dispatchAfter" TIMESTAMP(3);

CREATE INDEX "site_audit_runs_dispatch_ready_idx"
  ON "site_audit_runs" ("dispatchAfter", "priority", "createdAt", "id")
  WHERE "state" = 'queued';
