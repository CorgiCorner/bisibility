ALTER TABLE "site_audit_runs"
  ADD COLUMN "frontierEntries" INTEGER,
  ADD COLUMN "frontierCountedThrough" INTEGER,
  ADD COLUMN "discoveryLimited" BOOLEAN NOT NULL DEFAULT false;
