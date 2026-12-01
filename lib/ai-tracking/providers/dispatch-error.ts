import { AI_ACCESS_REFUSED } from "@/lib/providers/ai-access";
import { aiProviderAccessMessage } from "@/lib/providers/ai-access-message";
import type { TrackingEnvelope } from "./envelope";

/** The provider transport was never invoked, so zero spend is proved. */
export class TrackingDispatchDeniedError extends Error {
  constructor(
    cause: unknown,
    readonly reason = "dispatch_admission_refused",
  ) {
    super(cause instanceof Error ? cause.message : "Tracking dispatch admission refused.", {
      cause,
    });
  }
}
export class TrackingDeadlineError extends TrackingDispatchDeniedError {
  constructor() {
    super(new Error("Tracking deadline expired."), "deadline_expired");
  }
}
/**
 * DataForSEO refused the account itself (HTTP 403 or the restricted-account status
 * codes in lib/providers/ai-access.ts), so no task exists and zero spend is proved.
 * Carries the AI access reason the run evidence and UI map to an actionable message.
 */
export class TrackingProviderAccessError extends TrackingDispatchDeniedError {
  constructor() {
    super(new Error(aiProviderAccessMessage()), AI_ACCESS_REFUSED);
    this.name = "TrackingProviderAccessError";
  }
}
export function assertTrackingDeadline(deadline: string, now = Date.now()) {
  const end = Date.parse(deadline);
  if (!Number.isFinite(end) || end <= now) throw new TrackingDeadlineError();
  return end - now;
}

/** Preserve received evidence when its separate archive write fails. */
export class TrackingResponseCaptureError extends Error {
  #envelope: TrackingEnvelope;
  constructor(envelope: TrackingEnvelope, cause: unknown) {
    super("Tracking response could not be archived.", { cause });
    this.#envelope = envelope;
  }
  get envelope() {
    return this.#envelope;
  }
}
