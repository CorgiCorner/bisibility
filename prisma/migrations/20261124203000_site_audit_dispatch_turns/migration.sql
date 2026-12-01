CREATE TABLE "site_audit_dispatch_turns" (
  "ownerId" TEXT NOT NULL,
  "priority" INTEGER NOT NULL,
  "servedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("ownerId", "priority"),
  CONSTRAINT "site_audit_dispatch_turns_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
