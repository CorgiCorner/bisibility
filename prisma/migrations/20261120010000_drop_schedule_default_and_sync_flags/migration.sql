-- after-data-migration: 20260902033000_keyword_schedules_to_check_schedules
-- after-data-migration: 20261117213100_project_sync_pauses
-- data-migration-contract: self-guarding
BEGIN;
SET lock_timeout = '10s';
SELECT set_config('search_path', format('%I, pg_temp', current_schema()), true);
LOCK TABLE projects, check_schedules IN ACCESS EXCLUSIVE MODE;

DO $$
DECLARE
  sync_backfill_id constant text := '20261117213100_project_sync_pauses';
  sync_backfill_checksum constant text := '89cdf0fec60ec0740865aad57629e46532dbb6ea2fabe73b4502f6d3f42207dc';
BEGIN
  IF EXISTS (SELECT 1 FROM keywords) AND NOT EXISTS (
    SELECT 1 FROM data_migrations
    WHERE id = '20260902033000_keyword_schedules_to_check_schedules' AND "finishedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Run npm run db:migrate to finish the keyword schedule import before dropping the default flag';
  END IF;
  -- The locked empty projects table proves this backfill has no work. Record the
  -- no-op before deleting its inputs so db:migrate can recover a raw replay.
  IF NOT EXISTS (SELECT 1 FROM projects) THEN
    INSERT INTO data_migrations (id, checksum, "startedAt", "runCompletedAt", "finishedAt")
    VALUES (sync_backfill_id, sync_backfill_checksum, now(), now(), now())
    ON CONFLICT (id) DO NOTHING;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM data_migrations
    WHERE id = sync_backfill_id AND checksum = sync_backfill_checksum AND "finishedAt" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Run npm run db:migrate to finish the sync pause backfill before dropping the flags';
  END IF;
END $$;

-- Persist only the exceptional true values, with the same lifetime as the
-- schedule. Do not update schedule rows or advance their definition epochs.
CREATE TABLE measurement_legacy_schedule_defaults (
  "scheduleId" text NOT NULL,
  CONSTRAINT measurement_legacy_schedule_defaults_pkey PRIMARY KEY ("scheduleId"),
  CONSTRAINT "measurement_legacy_schedule_defaults_scheduleId_fkey"
    FOREIGN KEY ("scheduleId") REFERENCES check_schedules(id) ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO measurement_legacy_schedule_defaults ("scheduleId")
SELECT id FROM check_schedules WHERE "isDefault";

-- Table grants also cover future tables. Keep this projection SQL-owned even
-- after a grant refresh or when a self-hosted runtime owns its schema.
CREATE FUNCTION measurement_legacy_schedule_defaults_guard() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'UPDATE') AND pg_trigger_depth() > 1
    AND NOT EXISTS (SELECT 1 FROM check_schedules WHERE id = OLD."scheduleId")
  THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'definition_legacy_schedule_default_owned';
END $$;
CREATE TRIGGER measurement_legacy_schedule_defaults_write
  BEFORE INSERT OR UPDATE OR DELETE ON measurement_legacy_schedule_defaults
  FOR EACH ROW EXECUTE FUNCTION measurement_legacy_schedule_defaults_guard();
CREATE TRIGGER measurement_legacy_schedule_defaults_truncate
  BEFORE TRUNCATE ON measurement_legacy_schedule_defaults
  FOR EACH STATEMENT EXECUTE FUNCTION measurement_legacy_schedule_defaults_guard();

CREATE OR REPLACE FUNCTION measurement_definition_epochs() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE oldj jsonb; newj jsonb; fields text[]; col text; changed boolean;
BEGIN
  newj:=to_jsonb(NEW);
  IF TG_OP='INSERT' THEN
    IF coalesce((newj->>'measurementTargetEpoch')::bigint,0)<>0 OR coalesce((newj->>'measurementPolicyEpoch')::bigint,0)<>0 OR coalesce((newj->>'measurementEpoch')::bigint,0)<>0 THEN RAISE EXCEPTION 'definition_epoch_initial_value'; END IF;
    RETURN NEW;
  END IF;
  oldj:=to_jsonb(OLD);
  FOREACH col IN ARRAY (CASE WHEN TG_TABLE_NAME IN ('projects','keywords') THEN ARRAY['measurementTargetEpoch','measurementPolicyEpoch'] ELSE ARRAY['measurementEpoch'] END) LOOP
    fields:=CASE
      WHEN TG_TABLE_NAME='projects' AND col='measurementTargetEpoch' THEN ARRAY['publicId','domain','trackingScope']
      WHEN TG_TABLE_NAME='projects' THEN ARRAY['measurementPolicyConfig','restoreAlteredSerpResults']
      WHEN TG_TABLE_NAME='keywords' AND col='measurementTargetEpoch' THEN ARRAY['publicId','text','device','locationId','location','targetUrl','archivedAt']
      WHEN TG_TABLE_NAME='keywords' THEN ARRAY['checkScheduleId']
      WHEN TG_TABLE_NAME='locations' THEN ARRAY['kind','displayName','countryCode','regionCode','cityName','canonicalKey','gl','hl','languageCode','primaryGeoCode','primaryGeoName','secondaryGeoName']
      ELSE ARRAY['publicId','frequency','cronExpression','timeOfDay','timezone','jitterMinutes','serpDepth','providerPolicy','enabled','archivedAt'] END;
    changed:=EXISTS(SELECT 1 FROM unnest(fields) f WHERE oldj->f IS DISTINCT FROM newj->f);
    IF newj->col IS DISTINCT FROM oldj->col THEN
      -- Only a nested schedule/default trigger may conservatively increment its parent policy epoch.
      IF NOT (pg_trigger_depth()>1 AND col='measurementPolicyEpoch' AND (newj->>col)::bigint=(oldj->>col)::bigint+1 AND NOT changed) THEN RAISE EXCEPTION 'definition_epoch_owned'; END IF;
    ELSIF changed THEN
      newj:=jsonb_set(newj,ARRAY[col],to_jsonb((oldj->>col)::bigint+1));
    END IF;
  END LOOP;
  NEW:=jsonb_populate_record(NEW,newj);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION measurement_definition_source(project_ref text,keyword_ref text) RETURNS jsonb LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
SELECT jsonb_build_object(
  'projectId',p.id,'projectPublicId',p."publicId",'keywordId',k.id,'keywordPublicId',k."publicId",
  'epochs',jsonb_build_object('projectTarget',p."measurementTargetEpoch"::text,'projectPolicy',p."measurementPolicyEpoch"::text,'keywordTarget',k."measurementTargetEpoch"::text,'keywordPolicy',k."measurementPolicyEpoch"::text,'location',l."measurementEpoch"::text,'checkSchedule',c."measurementEpoch"::text),
  'target',jsonb_build_object('domain',p.domain,'text',k.text,'targetUrl',k."targetUrl",'device',k.device,'locationId',k."locationId",'keywordLocation',k.location,'archivedAt',k."archivedAt",
    'location',jsonb_build_object('id',l.id,'kind',l.kind,'displayName',l."displayName",'countryCode',l."countryCode",'regionCode',l."regionCode",'cityName',l."cityName",'canonicalKey',l."canonicalKey",'gl',l.gl,'hl',l.hl,'languageCode',l."languageCode",'primaryGeoCode',l."primaryGeoCode",'primaryGeoName',l."primaryGeoName",'secondaryGeoName',l."secondaryGeoName")),
  'policy',jsonb_build_object('restoreAlteredSerpResults',p."restoreAlteredSerpResults",'config',p."measurementPolicyConfig",
    'defaults',CASE WHEN d.id IS NULL THEN NULL ELSE jsonb_build_object('frequency',d.frequency,'cronExpression',d."cronExpression",'timezone',d.timezone,'jitterMinutes',d."jitterMinutes",'serpDepth',d."serpDepth",'device',d.device,'locationKey',d."locationKey",'country',d.country,'city',d.city,'serpStopOnMatch',d."serpStopOnMatch") END,
    'keywordSchedule',CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object('id',s.id,'frequency',s.frequency,'cronExpression',s."cronExpression",'timezone',s.timezone,'jitterMinutes',s."jitterMinutes",'serpDepth',s."serpDepth") END,
    'checkSchedule',CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'publicId',c."publicId",'projectId',c."projectId",'frequency',c.frequency,'cronExpression',c."cronExpression",'timezone',c.timezone,'jitterMinutes',c."jitterMinutes",'serpDepth',c."serpDepth",'enabled',c.enabled,'archivedAt',c."archivedAt",'providerPolicy',c."providerPolicy",'timeOfDay',c."timeOfDay",'isDefault',EXISTS(SELECT 1 FROM measurement_legacy_schedule_defaults legacy WHERE legacy."scheduleId"=c.id)) END))
FROM projects p JOIN keywords k ON k."projectId"=p.id JOIN locations l ON l.id=k."locationId"
LEFT JOIN project_defaults d ON d."projectId"=p.id LEFT JOIN keyword_schedules s ON s."keywordId"=k.id
LEFT JOIN check_schedules c ON c.id=k."checkScheduleId" AND c."projectId"=p.id
WHERE p.id=project_ref AND k.id=keyword_ref;
$$;

CREATE OR REPLACE FUNCTION measurement_definition_authority_intact() RETURNS boolean LANGUAGE sql STABLE SET search_path FROM CURRENT AS $$
SELECT current_setting('session_replication_role')='origin' AND
 (SELECT count(*)=11 FROM pg_constraint WHERE connamespace=current_schema()::regnamespace AND convalidated AND contype='f' AND conname IN ('measurement_keyword_schedule_project','measurement_target_keyword_fk','measurement_policy_keyword_fk','measurement_policy_target_fk','measurement_head_keyword_fk','measurement_head_policy_fk','measurement_binding_keyword_fk','measurement_binding_check_fk','measurement_binding_queue_fk','measurement_binding_policy_fk','measurement_observation_binding_fk')) AND
 EXISTS (SELECT 1 FROM pg_constraint
   WHERE conrelid=to_regclass('measurement_legacy_schedule_defaults') AND confrelid=to_regclass('check_schedules')
     AND conname='measurement_legacy_schedule_defaults_scheduleId_fkey' AND convalidated
     AND contype='f' AND confdeltype='c' AND confupdtype='c') AND
 (SELECT count(*)=16 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND (tgrelid,tgname) IN (
 (to_regclass('projects'),'measurement_projects_epochs'),(to_regclass('keywords'),'measurement_keywords_epochs'),(to_regclass('locations'),'measurement_locations_epochs'),(to_regclass('check_schedules'),'measurement_check_schedules_epochs'),
 (to_regclass('project_defaults'),'measurement_project_defaults_epoch'),(to_regclass('keyword_schedules'),'measurement_keyword_schedules_epoch'),
 (to_regclass('measurement_target_revisions'),'measurement_target_insert'),(to_regclass('measurement_policy_revisions'),'measurement_policy_insert'),(to_regclass('measurement_target_revisions'),'measurement_target_immutable'),(to_regclass('measurement_policy_revisions'),'measurement_policy_immutable'),
 (to_regclass('measurement_definition_heads'),'measurement_head_write'),(to_regclass('measurement_execution_bindings'),'measurement_binding_insert'),(to_regclass('measurement_execution_bindings'),'measurement_binding_immutable'),(to_regclass('observation_runs'),'measurement_observation_binding'),
 (to_regclass('measurement_legacy_schedule_defaults'),'measurement_legacy_schedule_defaults_write'),(to_regclass('measurement_legacy_schedule_defaults'),'measurement_legacy_schedule_defaults_truncate')));
$$;

DROP INDEX check_schedules_one_default_per_project;
ALTER TABLE check_schedules DROP COLUMN "isDefault";
ALTER TABLE projects DROP COLUMN "domainRatingEnabled", DROP COLUMN "sitemapMonitoringEnabled";
COMMIT;
