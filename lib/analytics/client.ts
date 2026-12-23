// Feature modules augment this registry through declaration merging, so the event union stays
// closed to arbitrary strings.
export interface AnalyticsEventRegistry {
  seo_cost_calculator_changed: true;
  seo_tool_opened: true;
  seo_tool_used: true;
  seo_challenge_joined: true;
  seo_challenge_card_ready: true;
  seo_challenge_card_download_clicked: true;
  module_navigation_clicked: true;
  product_action_clicked: true;
  getting_started_cta_clicked: true;
  login_failed: true;
  login_started: true;
  marketing_cta_clicked: true;
  onboarding_step_skipped: true;
  search_insights_chip_opened: true;
  search_insights_comparison_changed: true;
  search_insights_csv_exported: true;
  search_insights_drawer_pivot: true;
  search_insights_module_viewed: true;
  search_insights_period_changed: true;
  search_insights_track_clicked: true;
  setup_video_opened: true;
  ui_option_selected: true;
}

type AnalyticsEvent = keyof AnalyticsEventRegistry;

type AnalyticsProps = Record<string, unknown>;
export type AnalyticsPersonProperties = Record<`quiz_${string}`, string | string[]>;

type AnalyticsSink = {
  setPersonProperties?(properties: AnalyticsPersonProperties): void;
  track(event: AnalyticsEvent, props?: AnalyticsProps): void;
};

type QueuedEvent = { event: AnalyticsEvent; props?: AnalyticsProps; ts: number };

type AnalyticsProviderRuntime = {
  applyConsent(state: ConsentState): void;
  pauseConsent(state: ConsentState): void;
  identifyUser(userId: string): void;
  resetIdentity(): void;
  setReplay(enabled: boolean): void;
};

let consentScope = "anonymous";
let consentScopeRevision = 0;

export function readAnalyticsConsentScope(): number {
  return consentScopeRevision;
}

export function setAnalyticsConsentScope(userId?: string, authenticated = Boolean(userId)): void {
  const scope = authenticated ? `account:${userId ?? "unavailable"}` : "anonymous";
  if (scope !== consentScope) {
    consentScope = scope;
    consentScopeRevision += 1;
  }
}

let appliedConsent: ConsentState | undefined;
const consentListeners = new Set<() => void>();

export function readAppliedAnalyticsConsent(): ConsentState | undefined {
  return appliedConsent;
}

export function subscribeAnalyticsConsent(listener: () => void): () => void {
  consentListeners.add(listener);
  return () => {
    consentListeners.delete(listener);
  };
}

export function notifyAnalyticsConsent(): void {
  for (const listener of consentListeners) listener();
}

let providerRuntime: AnalyticsProviderRuntime | undefined;

declare global {
  interface Window {
    bisibilityAnalyticsQueue?: QueuedEvent[];
    bisibilityAnalytics?: AnalyticsSink;
  }
}

export function track(event: AnalyticsEvent, props?: AnalyticsProps): void {
  if (typeof window === "undefined") return;
  // Contract: the analytics sink drains and clears the queue once at install,
  // and `track` stops queueing from then on. Before the sink exists, events
  // accumulate in the queue; once the sink is installed, `track` calls it
  // directly and never touches the queue again.
  if (window.bisibilityAnalytics) {
    window.bisibilityAnalytics.track(event, props);
    return;
  }
  if (!window.bisibilityAnalyticsQueue) {
    window.bisibilityAnalyticsQueue = [];
  }
  window.bisibilityAnalyticsQueue.push({ event, props, ts: Date.now() });
}

export function setPersonProperties(properties: AnalyticsPersonProperties): void {
  if (typeof window === "undefined") return;
  window.bisibilityAnalytics?.setPersonProperties?.(properties);
}

export function installAnalyticsProviderRuntime(runtime: AnalyticsProviderRuntime): void {
  providerRuntime = runtime;
}

export function applyAnalyticsConsent(state: ConsentState): void {
  appliedConsent = { ...state };
  providerRuntime?.applyConsent(state);
  notifyAnalyticsConsent();
}

// A same-account refresh blocks capture without treating unknown permission as withdrawal.
export function pauseAnalyticsConsent(state: ConsentState): void {
  const paused = { ...state, analytics: false };
  appliedConsent = paused;
  providerRuntime?.pauseConsent(paused);
}

export function setAnalyticsReplay(enabled: boolean): void {
  providerRuntime?.setReplay(enabled);
}

export function identifyAnalyticsUser(userId: string): void {
  providerRuntime?.identifyUser(userId);
}

export function resetAnalyticsIdentity(): void {
  providerRuntime?.resetIdentity();
}

export type { AnalyticsEvent, AnalyticsProps };

import type { ConsentState } from "@/lib/analytics/consent";
