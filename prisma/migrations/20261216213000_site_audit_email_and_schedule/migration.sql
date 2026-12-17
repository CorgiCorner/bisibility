-- Add Site Audit completion notification type, per-project email mode, global user opt-out, and Free dormancy pause state.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'site_audit_complete';

CREATE TYPE "SiteAuditEmailMode" AS ENUM ('every_crawl', 'changes_or_errors', 'off');

ALTER TABLE "users"
ADD COLUMN IF NOT EXISTS "siteAuditEmailUnsubscribedAt" TIMESTAMP(3);

ALTER TABLE "notification_preferences"
ADD COLUMN IF NOT EXISTS "siteAuditEmail" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN IF NOT EXISTS "siteAuditEmailMode" "SiteAuditEmailMode" NOT NULL DEFAULT 'every_crawl',
ADD COLUMN IF NOT EXISTS "siteAuditInApp" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "project_overview_schedules"
ADD COLUMN IF NOT EXISTS "siteAuditPausedReason" TEXT,
ADD COLUMN IF NOT EXISTS "siteAuditPauseNotifiedAt" TIMESTAMP(3);
