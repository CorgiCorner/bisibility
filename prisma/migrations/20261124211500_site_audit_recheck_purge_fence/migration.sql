-- Older workers update the purge marker after clearing their subset of page facts.
CREATE FUNCTION redact_site_audit_recheck_status() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE agent_reports
  SET body = body - 'observedStatus'
  WHERE id = NEW."reportId" AND kind = 'site_audit_recheck' AND body ? 'observedStatus';
  RETURN NEW;
END;
$$;

CREATE TRIGGER redact_site_audit_recheck_status
BEFORE UPDATE OF "detailsPurgedAt" ON site_audit_retention
FOR EACH ROW
WHEN (NEW."detailsPurgedAt" IS NOT NULL AND OLD."detailsPurgedAt" IS NULL)
EXECUTE FUNCTION redact_site_audit_recheck_status();

UPDATE agent_reports report
SET body = report.body - 'observedStatus'
FROM site_audit_retention policy
WHERE report.id = policy."reportId" AND report.kind = 'site_audit_recheck'
  AND policy."detailsPurgedAt" IS NOT NULL AND report.body ? 'observedStatus';
