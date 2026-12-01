CREATE TABLE "site_audit_retention" (
  "reportId" TEXT NOT NULL PRIMARY KEY,
  "frontierUntil" TIMESTAMP(3),
  "frontierPurgedAt" TIMESTAMP(3),
  "detailsUntil" TIMESTAMP(3),
  "detailsPurgedAt" TIMESTAMP(3),
  "summaryUntil" TIMESTAMP(3),
  CONSTRAINT "site_audit_retention_reportId_fkey"
    FOREIGN KEY ("reportId") REFERENCES "agent_reports" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "site_audit_retention_frontierUntil_reportId_idx"
  ON "site_audit_retention" ("frontierUntil", "reportId");
CREATE INDEX "site_audit_retention_detailsUntil_reportId_idx"
  ON "site_audit_retention" ("detailsUntil", "reportId");
CREATE INDEX "site_audit_retention_summaryUntil_reportId_idx"
  ON "site_audit_retention" ("summaryUntil", "reportId");
