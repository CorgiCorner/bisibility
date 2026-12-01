CREATE TABLE "site_audit_origin_pacing" (
  "origin" TEXT NOT NULL PRIMARY KEY,
  "token" TEXT,
  "leasedUntil" TIMESTAMP(3),
  "requestAfter" TIMESTAMP(3) NOT NULL
);

CREATE INDEX "site_audit_origin_pacing_requestAfter_idx"
  ON "site_audit_origin_pacing" ("requestAfter");
