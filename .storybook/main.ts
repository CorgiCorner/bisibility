import { realpathSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/nextjs-vite";
import { type Plugin, searchForWorkspaceRoot } from "vite";
import { adminPageAliases } from "./admin-page-extension";
import {
  modelPlaygroundStoryBoundaries,
  resolveModelPlaygroundStoryBoundary,
} from "./model-playground-story-boundary";

const aiResearchActionsStub = fileURLToPath(
  new URL("./ai-research-action-stubs.ts", import.meta.url),
);
const runtimeStubs = fileURLToPath(new URL("./browser-runtime-stubs.tsx", import.meta.url));
const announcementActionsStub = fileURLToPath(
  new URL("./instance-announcement-stubs.ts", import.meta.url),
);
const temporalRuntimeStubs = fileURLToPath(new URL("./temporal-runtime-stubs.ts", import.meta.url));
const keywordActionStub = fileURLToPath(new URL("./keyword-action-stubs.ts", import.meta.url));
const keywordSuggestionStub = fileURLToPath(
  new URL("./keyword-suggestion-action-stubs.ts", import.meta.url),
);
const rankRunActionStub = fileURLToPath(new URL("./rank-run-action-stubs.ts", import.meta.url));
const prismaRuntimeStub = fileURLToPath(new URL("./prisma-runtime-stub.ts", import.meta.url));
const imageStub = fileURLToPath(new URL("./next-image-stub.tsx", import.meta.url));
const fontStub = fileURLToPath(new URL("./next-font-stub.ts", import.meta.url));
const catalogFilesStub = fileURLToPath(new URL("./catalog-files-stub.ts", import.meta.url));
export const rankRunActionBoundaries = {
  "@/lib/actions/rank-check-run-launch": rankRunActionStub,
} as const;
export const keywordActionBoundaries = {
  "@/lib/schedules/preview-client": fileURLToPath(
    new URL("./schedule-review-action-stubs.ts", import.meta.url),
  ),
  ...modelPlaygroundStoryBoundaries,
  "@/lib/actions/serp-playground": fileURLToPath(
    new URL("./serp-playground-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/serp-overview-fetch": fileURLToPath(
    new URL("./serp-overview-fetch-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/serp-url-repair": fileURLToPath(
    new URL("./serp-url-repair-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/domain-verification": fileURLToPath(
    new URL("./domain-verification-action-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/prompt-research": fileURLToPath(
    new URL("./prompt-research-action-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/achievements": fileURLToPath(
    new URL("./achievement-action-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/project-data-cache": fileURLToPath(
    new URL("./data-cache-action-stubs.ts", import.meta.url),
  ),

  "@/lib/actions/provider-comparison": fileURLToPath(
    new URL("./provider-comparison-stubs.ts", import.meta.url),
  ),
  "@/lib/actions/keyword-delete-impact": keywordActionStub,
  "@/lib/actions/keyword-suggest": keywordSuggestionStub,
  "@/lib/actions/keyword-suggestion-sources": keywordSuggestionStub,
  "@/lib/actions/ranked-keywords": keywordSuggestionStub,
  "@/lib/actions/keyword-export-action": keywordActionStub,
  "@/lib/actions/keyword-import-refresh": keywordActionStub,
  "@/lib/actions/project-markets": keywordActionStub,
  "@/lib/actions/provider-allocation": fileURLToPath(
    new URL("./provider-allocation-stubs.ts", import.meta.url),
  ),
} as const;
const rankRunActionPrefix = "@/lib/actions/rank-check-run-";
const serverActionAliases = [
  "@/app/(regional)/app/account/actions",
  "@/app/(regional)/app/account/preferences/actions",
  "@/app/(regional)/app/settings/actions",
  "@/app/(regional)/onboarding/actions",
  "@/lib/actions/_shared",
  "@/lib/actions/account",
  "@/lib/actions/ai-research",
  "@/lib/actions/alert-feed",
  "@/lib/actions/alerts",
  "@/lib/actions/analytics-consent",
  "@/lib/actions/apiKey",
  "@/lib/actions/cloud",
  "@/lib/actions/competitor-set",
  "@/lib/actions/competitors",
  "@/lib/actions/default-project",
  "@/lib/actions/keyword",
  "@/lib/actions/keyword-import-export",
  "@/lib/actions/instance-migration",
  "@/lib/actions/notification-prefs",
  "@/lib/actions/notifications",
  "@/lib/actions/project",
  "@/lib/actions/project-market-create",
  "@/lib/actions/project-market-devices",
  "@/lib/actions/providers",
  "@/lib/actions/provider-recovery",
  "@/lib/actions/provider-ui",
  "@/lib/actions/rank-check-status",
  "@/lib/actions/rankCheck",
  "@/lib/actions/saved-views",
  "@/lib/actions/sample-data",
  "@/lib/actions/schedule",
  "@/lib/actions/search-insights",
  "@/lib/actions/search-insights-drawers",
  "@/lib/actions/search-insights-rows",
  "@/lib/actions/settings",
  "@/lib/actions/signals",
  "@/lib/actions/slack",
  "@/lib/actions/tags",
  "@/lib/actions/team",
  "@/lib/actions/traffic-sync",
  "@/lib/actions/waitlist",
  "@/lib/actions/workspace",
];
const serverActionPattern =
  /^@\/(?:app\/\(regional\)\/(?:app\/(?:account(?:\/preferences)?|settings)|cloud\/import|onboarding)\/actions|lib\/actions\/(?:_shared|account|ai-research|alert-feed|alerts|analytics-consent|apiKey|cloud|competitor-set|competitors|default-project|keyword|keyword-import-export|instance-migration|notification-prefs|notifications|project|project-market-create|project-market-devices|providers|provider-recovery|provider-ui|rank-check-status|rankCheck|saved-views|sample-data|schedule|search-insights(?:-drawers|-rows)?|settings|signals|slack|tags|team|traffic-sync|waitlist|workspace))$/;
const runtimeStubPatterns = [
  /[\\/](?:credential-source|credits-bonus|first-result|payment)-actions(?:\.ts)?$/,
  /^@\/components\/shell\/keyword-search$/,
  /^@\/lib\/api\/ratelimit$/,
  /^@\/lib\/auth\/(auth|client|otp-resend|request-login-code|session)$/,
  /^@\/lib\/redis$/,
  /[\\/]components[\\/]shell[\\/]keyword-search\.ts$/,
  /[\\/]lib[\\/]api[\\/]ratelimit\.ts$/,
  /[\\/]lib[\\/]auth[\\/](auth|client|otp-resend|request-login-code|session)\.ts$/,
  /[\\/]lib[\\/]redis\.ts$/,
];
const prismaRuntimeStubPatterns = [
  /^@\/lib\/db\/prisma$/,
  /^@\/lib\/generated\/prisma\/client$/,
  /[\\/]lib[\\/]db[\\/]prisma\.ts$/,
  /[\\/]lib[\\/]generated[\\/]prisma[\\/]client\.ts$/,
];
const nodeRuntimeStubPattern = /^node:(async_hooks|crypto|dns\/promises|net|tls)$/;

const adminActionStub = fileURLToPath(new URL("./instance-admin-action-stubs.ts", import.meta.url));
const adminActionBoundaries = {
  "@/lib/actions/instance-admin-pages": adminActionStub,
  "@/lib/actions/instance-admin": adminActionStub,
  "@/lib/actions/instance-admin-account-actions": adminActionStub,
  "@/lib/actions/instance-mail-settings": adminActionStub,
  "@/lib/actions/assistant-kill-switch": adminActionStub,
};

export const runtimeAliases = {
  ...adminPageAliases,
  ...adminActionBoundaries,
  "@/lib/actions/run-tray": fileURLToPath(new URL("./run-tray-action-stubs.ts", import.meta.url)),
  "@/lib/actions/instance-announcements": announcementActionsStub,
  "@/lib/actions/metering-recovery": fileURLToPath(
    new URL("./recovery-action-stubs.ts", import.meta.url),
  ),
  "@/lib/roadmap/actions": fileURLToPath(new URL("./roadmap-action-stubs.ts", import.meta.url)),
  "@/components/cost-estimate/useCostEstimate": fileURLToPath(
    new URL("../tests/cost-estimate.ts", import.meta.url),
  ),
  ...Object.fromEntries(serverActionAliases.map((name) => [name, runtimeStubs])),
  "@/lib/actions/ai-research": aiResearchActionsStub,
  ...keywordActionBoundaries,
  ...rankRunActionBoundaries,
  "@/components/shell/keyword-search": runtimeStubs,
  "@/lib/auth/auth": runtimeStubs,
  "@/lib/auth/client": runtimeStubs,
  "@/lib/auth/otp-resend": runtimeStubs,
  "@/lib/auth/request-login-code": runtimeStubs,
  "@/lib/api/ratelimit": runtimeStubs,
  "@/lib/auth/session": runtimeStubs,
  "@/lib/db/prisma": prismaRuntimeStub,
  "@/lib/generated/prisma/client": prismaRuntimeStub,
  "@/lib/redis/redis": runtimeStubs,
  "@/lib/queries/notifications": runtimeStubs,
  "@upstash/ratelimit": runtimeStubs,
  "@upstash/redis": runtimeStubs,
  "@grpc/grpc-js": runtimeStubs,
  "@temporalio/activity": temporalRuntimeStubs,
  "@temporalio/client": temporalRuntimeStubs,
  "@temporalio/common": temporalRuntimeStubs,
  "@temporalio/worker": temporalRuntimeStubs,
  "@temporalio/workflow": temporalRuntimeStubs,
  async_hooks: runtimeStubs,
  "client-only": runtimeStubs,
  crypto: runtimeStubs,
  "geist/font/mono": fontStub,
  "geist/font/sans": fontStub,
  net: runtimeStubs,
  "next/cache": runtimeStubs,
  "next/font/google": fontStub,
  "next/font/local": fontStub,
  "next/headers": runtimeStubs,
  "next/image": imageStub,
  "next/link": runtimeStubs,
  "next/navigation": runtimeStubs,
  "next/server": runtimeStubs,
  "@/i18n/catalog-files.server": catalogFilesStub,
  "node:async_hooks": runtimeStubs,
  "node:crypto": runtimeStubs,
  "node:dns/promises": runtimeStubs,
  "node:net": runtimeStubs,
  "node:tls": runtimeStubs,
  redis: runtimeStubs,
  "server-only": runtimeStubs,
  tls: runtimeStubs,
};

function candidateModuleIds(source: string, importer?: string): string[] {
  const cleanSource = source.split("?", 1)[0];
  if (!(importer && cleanSource.startsWith("."))) {
    return [cleanSource];
  }

  const importerPath = importer.split("?", 1)[0];
  const absoluteSource = resolve(dirname(importerPath), cleanSource);
  return [cleanSource, absoluteSource, `${absoluteSource}.ts`, `${absoluteSource}.tsx`];
}

function matchesAny(patterns: RegExp[], candidates: string[]): boolean {
  return patterns.some((pattern) => candidates.some((candidate) => pattern.test(candidate)));
}

export function resolveRankRunActionBoundary(source: string): string | null {
  if (!source.startsWith(rankRunActionPrefix)) return null;
  if (source in rankRunActionBoundaries) {
    return rankRunActionBoundaries[source as keyof typeof rankRunActionBoundaries];
  }
  throw new Error(`Missing Storybook rank-run action boundary mapping for "${source}".`);
}
function resolveKeywordActionBoundary(source: string): string | null {
  if (source.replaceAll("\\", "/").endsWith("/lib/schedules/preview-client.ts"))
    return keywordActionBoundaries["@/lib/schedules/preview-client"];
  if (source in keywordActionBoundaries) {
    return keywordActionBoundaries[source as keyof typeof keywordActionBoundaries];
  }
  return null;
}

export const runtimeStubPlugin = {
  name: "storybook-runtime-stubs",
  enforce: "pre",
  resolveId(source, importer) {
    const modelBoundary = resolveModelPlaygroundStoryBoundary(source, importer);
    if (modelBoundary) return modelBoundary;
    if (source === "@/lib/actions/ai-research") return aiResearchActionsStub;
    if (source === "@/lib/actions/instance-announcements") return announcementActionsStub;
    if (source in adminActionBoundaries)
      return adminActionBoundaries[source as keyof typeof adminActionBoundaries];
    const candidates = candidateModuleIds(source, importer);
    const cleanSource = source.split("?", 1)[0] ?? source;
    const keywordActionBoundary = resolveKeywordActionBoundary(cleanSource);
    const rankRunBoundary = resolveRankRunActionBoundary(cleanSource);

    if (keywordActionBoundary) return keywordActionBoundary;
    if (rankRunBoundary) return rankRunBoundary;

    if (
      serverActionPattern.test(source) ||
      nodeRuntimeStubPattern.test(source) ||
      matchesAny(runtimeStubPatterns, candidates)
    ) {
      return runtimeStubs;
    }

    if (matchesAny(prismaRuntimeStubPatterns, candidates)) {
      return prismaRuntimeStub;
    }

    return null;
  },
} satisfies Plugin;

const config: StorybookConfig = {
  stories: ["../components/**/*.stories.@(ts|tsx)"],
  framework: {
    name: "@storybook/nextjs-vite",
    options: {},
  },
  viteFinal: async (viteConfig) => {
    const root = fileURLToPath(new URL("../", import.meta.url));
    viteConfig.server ??= {};
    viteConfig.server.fs ??= {};
    // Worktrees can share dependencies through a symlink. Permit the real font
    // assets so browser layout checks use the same typefaces as the application.
    viteConfig.server.fs.allow = [
      ...(viteConfig.server.fs.allow ?? [searchForWorkspaceRoot(root)]),
      realpathSync(resolve(root, "node_modules/geist/dist/fonts")),
    ];
    viteConfig.resolve ??= {};
    const existingAliases = viteConfig.resolve.alias;
    viteConfig.resolve.alias = Array.isArray(existingAliases)
      ? [
          ...Object.entries(runtimeAliases).map(([find, replacement]) => ({
            find,
            replacement,
          })),
          ...existingAliases,
        ]
      : { ...(existingAliases ?? {}), ...runtimeAliases };
    viteConfig.plugins = [runtimeStubPlugin, ...(viteConfig.plugins ?? [])];

    return viteConfig;
  },
};

export default config;
