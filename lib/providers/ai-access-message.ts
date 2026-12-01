import "server-only";
import { type DeploymentMode, deploymentMode } from "@/lib/deployment/deployment";

/**
 * Actionable copy for a DataForSEO account that cannot use the AI Optimization /
 * LLM APIs. Self-hosters own the account; on Cloud the hosted provider account is
 * the cause, so the user is pointed at support instead of their own settings.
 */
export function aiProviderAccessMessage(mode: DeploymentMode = deploymentMode()) {
  return mode === "cloud"
    ? "AI Visibility is unavailable: the hosted DataForSEO account cannot use the AI/LLM APIs. Contact support; your project, keys and billing are not the cause."
    : "AI Visibility needs AI/LLM API access enabled on your DataForSEO account. Enable the AI Optimization API for this account and make sure the account is verified, then retry.";
}
