import "server-only";
import type {
  UsageBudgetExtension,
  UsageBudgetExtensionInput,
} from "@/components/settings/usage-budget-extension-types";
import { ProviderAccessScopeProvider } from "@/components/ui/ProviderAccessScopeProvider";
import { readProjectProviderAccessScope } from "@/lib/queries/provider-access-scope";
import type { ReactNode } from "react";

export async function renderProjectDataSourceExtension(
  children: ReactNode | Promise<ReactNode>,
  projectRef: string,
): Promise<ReactNode> {
  const [{ scope }, content] = await Promise.all([
    readProjectProviderAccessScope(projectRef),
    children,
  ]);
  return <ProviderAccessScopeProvider scope={scope}>{content}</ProviderAccessScopeProvider>;
}

export async function renderAccountDataSourceExtension(
  children: ReactNode | Promise<ReactNode>,
  _options: Readonly<{ onboardingOffer?: boolean }> = {},
): Promise<ReactNode> {
  return children;
}

export async function renderAccountUsageBudgetExtension(
  _input: Readonly<UsageBudgetExtensionInput>,
): Promise<UsageBudgetExtension | null> {
  return null;
}
