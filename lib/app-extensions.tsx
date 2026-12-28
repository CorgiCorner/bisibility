import "@/lib/deployment/runtime-env.generated";
import type { AppLocale } from "@/i18n/config";
import { COST_CALCULATOR_PATH } from "@/lib/cost-estimate/calculator-query";
import type { SupportWidgetPayload, SupportWidgetSession } from "@/lib/support/widget-contract";
import type { ReactNode } from "react";

export type { SupportWidgetPayload, SupportWidgetSession } from "@/lib/support/widget-contract";

function plausibleScriptSource(baseUrl: string) {
  try {
    const url = new URL(baseUrl.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;

    url.hash = "";
    url.search = "";
    return `${url.toString().replace(/\/+$/, "")}/js/script.js`;
  } catch {
    return null;
  }
}

export function plausibleScriptConfig(env: NodeJS.ProcessEnv = process.env) {
  const domain = env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN?.trim();
  const baseUrl = env.NEXT_PUBLIC_PLAUSIBLE_URL?.trim();
  if (!domain || !baseUrl) return null;

  const src = plausibleScriptSource(baseUrl);
  return src ? { domain, src } : null;
}

function renderHead(): ReactNode {
  const config = plausibleScriptConfig();
  if (!config) return null;

  return <script async data-domain={config.domain} src={config.src} />;
}

function getSupportWidgetPayload(
  _session: SupportWidgetSession,
): Promise<SupportWidgetPayload | null> {
  return Promise.resolve(null);
}

function renderSupportWidget(_session: SupportWidgetSession): Promise<ReactNode> {
  return Promise.resolve(null);
}

/** Self-hosted builds have no in-app support channel. */
function supportAvailable() {
  return false;
}

async function renderOnboardingQuizSlot(children: ReactNode): Promise<ReactNode> {
  return children;
}

function onboardingCostCalculatorPath(_locale: AppLocale) {
  return COST_CALCULATOR_PATH;
}

async function guardAccountSurface(_userId: string): Promise<void> {}

async function entryPathWithoutProjects(): Promise<string | null> {
  return null;
}

export const appExtensions = {
  entryPathWithoutProjects,
  guardAccountSurface,
  getSupportWidgetPayload,
  renderHead,
  renderSupportWidget,
  supportAvailable,
  renderOnboardingQuizSlot,
  onboardingCostCalculatorPath,
};
