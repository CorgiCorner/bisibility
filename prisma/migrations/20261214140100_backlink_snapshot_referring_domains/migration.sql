ALTER TABLE "backlink_snapshots" ADD COLUMN IF NOT EXISTS "referringDomains" JSONB;
