import type { Action, ResourceType } from "@/lib/auth/authorize";
import type { DataSyncKind } from "@/lib/schedules/types";

/**
 * A data sync state change needs the permission of the control that already toggles that sync,
 * so a schedule tool never opens a sync to a role its own control refuses.
 */
export const dataSyncStatePermission = {
  // lib/actions/domain-rating.ts
  domain_rating: { action: "manage", type: "provider_connection" },
  // lib/sitemap/monitors.ts (web toggle and the sitemap monitor REST endpoints)
  sitemap: { action: "update", type: "sitemap_monitor" },
  // The import follows the Search Console connection controls in lib/actions/providers.ts.
  search_console: { action: "manage", type: "provider_connection" },
  // lib/actions/page-indexing.ts
  page_indexing: { action: "update", type: "project" },
} as const satisfies Record<DataSyncKind, { action: Action; type: ResourceType }>;

export function requireDataSyncStatePermission(
  requirePermission: (action: Action, type: ResourceType) => unknown,
  syncKind: DataSyncKind,
) {
  const { action, type } = dataSyncStatePermission[syncKind];
  requirePermission(action, type);
}
