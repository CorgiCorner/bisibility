// Server rendering and element/model assertions do not need a browser environment.
export const nodeRenderTests = [
  "app/(static)/layout.server.test.tsx",
  "components/ui/ZonedTime.server.test.tsx",
  "components/account/PersonalTokensSection.server.test.tsx",
  "components/marketing/features/inbound-links.test.tsx",
  "app/(regional)/(auth)/login/layout.test.tsx",
  "app/(regional)/(auth)/login/page.test.tsx",
  "app/(regional)/(auth)/oauth/consent/page.test.tsx",
  "app/(regional)/(auth)/two-factor/page.test.tsx",
  "app/(marketing-current)/(home)/layout.test.tsx",
  "app/(static)/(marketing)/layout.test.tsx",
  "app/(static)/(marketing)/features/page.test.tsx",
  "app/(static)/(marketing)/features/rank-tracking/page.test.tsx",
  "app/(static)/(marketing)/features/serp-history/page.test.tsx",
  "app/(static)/(marketing)/features/keyword-research/page.test.tsx",
  "app/(static)/(marketing)/features/domain-overview/page.test.tsx",
  "app/(static)/(marketing)/features/backlinks/page.test.tsx",
  "app/(static)/(marketing)/features/search-console/page.test.tsx",
  "app/(static)/(marketing)/features/mcp-server/page.test.tsx",
  "app/(static)/(marketing)/features/api/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/gcs-insights/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/getting-started/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/prompt-research/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/settings/(sections)/markets/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/settings/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/annotations/page.test.tsx",
  "app/(regional)/app/(workspace)/[project]/timeline/page.test.tsx",
  "app/(regional)/app/(workspace)/account/layout.test.tsx",
  "app/(regional)/app/(workspace)/workspace-shell.test.tsx",
  "app/(regional)/app/admin/layout.test.tsx",
  "app/(regional)/app/admin/page.test.tsx",
  "app/(regional)/app/not-found.test.tsx",
  "app/(regional)/app/overview/page.test.tsx",
  "app/(regional)/app/page.test.tsx",
  "app/(regional)/cloud/layout.test.tsx",
  "app/(regional)/onboarding/layout.test.tsx",
  "app/opengraph-image.test.tsx",
  "app/providers.ssr.test.tsx",
  "app/(regional)/setup/page.test.tsx",
  "components/admin/AdminPrimitives.test.tsx",
  "components/auth/OAuthConsentExpired.test.tsx",
  "components/dates/DateFormatProvider.test.tsx",
  "components/keywords/KeywordPendingEmptyState.test.tsx",
  "components/marketing/content/integrations/ConnectFromCode.test.tsx",
  "components/research/research-results-columns.test.tsx",
  "components/research/research-results-model.test.tsx",
  "components/research/research-results-view.test.tsx",
  "components/shell/PageContent.test.tsx",
  "components/ui/MenuActionFooter.test.tsx",
  "components/ui/SharedControls.server.test.tsx",
  "components/ui/provider-logo-url.test.tsx",
  "lib/app-extensions.test.tsx",
];

// Hydration can retain React renderer marks across files. The static layout script-queue test
// also failed in a shared-worker run, so it uses a fresh process while its state leak is unresolved.
export const isolatedNodeRenderTests = [
  "app/(static)/layout.server.test.tsx",
  "components/account/PersonalTokensSection.server.test.tsx",
  "components/ui/ZonedTime.server.test.tsx",
];

// Compiler scans need a fresh process so their graph does not overlap retained shared-worker state.
export const isolatedCompilerScanTests = ["i18n/model-playground-catalogs.test.ts"];

// Starting the real error reporting SDK patches console, fetch and process handlers for good.
export const isolatedSdkTests = ["lib/observability/sentry-privacy.test.ts"];
