ALTER TABLE local_monitor_launch_intents
  DROP CONSTRAINT local_monitor_launch_intents_reason_check,
  ADD CONSTRAINT local_monitor_launch_intents_reason_check
    CHECK (reason IN (
      'expired', 'access_revoked', 'source_changed', 'admission_refused', 'activation_required',
      'provider_evidence_required', 'interrupted_before_dispatch', 'unavailable'
    ));
