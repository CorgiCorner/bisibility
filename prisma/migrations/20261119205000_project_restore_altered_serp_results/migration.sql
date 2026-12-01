-- Project owners can turn off restored Google results. On remains the default.
ALTER TABLE "projects" ADD COLUMN "restoreAlteredSerpResults" BOOLEAN NOT NULL DEFAULT true;

-- Semantic epochs are owned by the database, including settings A -> B -> A.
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
      ELSE ARRAY['publicId','frequency','cronExpression','timeOfDay','timezone','jitterMinutes','serpDepth','providerPolicy','enabled','archivedAt','isDefault'] END;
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
    'checkSchedule',CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('id',c.id,'publicId',c."publicId",'projectId',c."projectId",'frequency',c.frequency,'cronExpression',c."cronExpression",'timezone',c.timezone,'jitterMinutes',c."jitterMinutes",'serpDepth',c."serpDepth",'enabled',c.enabled,'archivedAt',c."archivedAt",'providerPolicy',c."providerPolicy",'timeOfDay',c."timeOfDay",'isDefault',c."isDefault") END))
FROM projects p JOIN keywords k ON k."projectId"=p.id JOIN locations l ON l.id=k."locationId"
LEFT JOIN project_defaults d ON d."projectId"=p.id LEFT JOIN keyword_schedules s ON s."keywordId"=k.id
LEFT JOIN check_schedules c ON c.id=k."checkScheduleId" AND c."projectId"=p.id
WHERE p.id=project_ref AND k.id=keyword_ref;
$$;
