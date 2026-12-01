CREATE TABLE "site_audit_origin_requests" (
  "id" BIGSERIAL NOT NULL PRIMARY KEY,
  "domainKey" VARCHAR(64) NOT NULL,
  "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "site_audit_origin_requests_domainKey_attemptedAt_idx"
  ON "site_audit_origin_requests" ("domainKey", "attemptedAt");

CREATE INDEX "site_audit_origin_requests_attemptedAt_id_idx"
  ON "site_audit_origin_requests" ("attemptedAt", "id");
