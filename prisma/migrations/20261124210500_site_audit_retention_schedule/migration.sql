-- Enforce retention on run transitions even when an older worker writes the state.
CREATE FUNCTION sync_site_audit_retention_schedule() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  stopped_at TIMESTAMP(3);
BEGIN
  IF NEW.state IN ('queued', 'running') THEN
    IF TG_OP = 'UPDATE' AND OLD.state NOT IN ('queued', 'running') THEN
      UPDATE site_audit_retention
      SET "frontierUntil" = NULL, "detailsUntil" = NULL, "summaryUntil" = NULL
      WHERE "reportId" = NEW."reportId"
        AND "frontierPurgedAt" IS NULL AND "detailsPurgedAt" IS NULL;
    END IF;
    RETURN NEW;
  END IF;

  stopped_at := COALESCE(NEW."completedAt", NEW."updatedAt");
  UPDATE site_audit_retention
  SET "frontierUntil" = stopped_at + CASE WHEN NEW.state = 'complete'
        OR NEW."stopReason" = 'discovery_limit' THEN INTERVAL '0 days' ELSE INTERVAL '7 days' END,
      "detailsUntil" = stopped_at + INTERVAL '30 days',
      "summaryUntil" = stopped_at + INTERVAL '12 months'
  WHERE "reportId" = NEW."reportId" AND "detailsUntil" IS NULL AND "detailsPurgedAt" IS NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER sync_site_audit_retention_schedule
AFTER INSERT OR UPDATE OF state ON site_audit_runs
FOR EACH ROW EXECUTE FUNCTION sync_site_audit_retention_schedule();

WITH expired_schedule AS (
  SELECT policy."reportId", run.state, run."stopReason",
         COALESCE(run."completedAt", run."updatedAt") AS stopped_at
  FROM site_audit_retention policy JOIN site_audit_runs run ON run."reportId" = policy."reportId"
  WHERE policy."detailsUntil" IS NULL AND policy."detailsPurgedAt" IS NULL
    AND run.state NOT IN ('queued', 'running')
)
UPDATE site_audit_retention policy
SET "frontierUntil" = schedule.stopped_at + CASE WHEN schedule.state = 'complete'
      OR schedule."stopReason" = 'discovery_limit' THEN INTERVAL '0 days' ELSE INTERVAL '7 days' END,
    "detailsUntil" = schedule.stopped_at + INTERVAL '30 days',
    "summaryUntil" = schedule.stopped_at + INTERVAL '12 months'
FROM expired_schedule schedule
WHERE policy."reportId" = schedule."reportId"
  AND policy."detailsUntil" IS NULL AND policy."detailsPurgedAt" IS NULL;

UPDATE agent_reports report
SET body = report.body - 'observedStatus'
FROM site_audit_retention policy
WHERE report.id = policy."reportId" AND report.kind = 'site_audit_recheck'
  AND policy."detailsPurgedAt" IS NOT NULL AND report.body ? 'observedStatus';
