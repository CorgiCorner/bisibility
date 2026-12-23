import "server-only";

import { loadDataSources } from "@/lib/data-sources/load";
import { prisma } from "@/lib/db/prisma";
import {
  hydrateProjectsOverview,
  type ProjectOverviewItem,
} from "@/lib/queries/projects-overview-hydrate";
import { asProjectRef } from "@/lib/routing/app-path";
import { trackedProjectDomain } from "@/lib/schemas/project";
import type { PersonalApiContext } from "./context";
import { decodeCursor, encodeCursor, parseLimit, splitPage } from "./pagination";
import { dataSourceResource } from "./project-data-sources";
import { requireApiPublicId } from "./public-id";
import { listResponse } from "./responses";

export const PROJECT_SUMMARY_PAGE = 50;

function metricsResource(item: ProjectOverviewItem) {
  const { gsc, tracked } = item;
  return {
    domain_rating: item.domainRating,
    rankings: {
      average_position: tracked.avgPosition,
      declined_count: tracked.declined,
      improved_count: tracked.improved,
      keyword_count: tracked.total,
      last_check_at: tracked.lastCheckedAt,
      ranked_count: tracked.checked,
      top_3_count: tracked.top3,
      top_10_count: tracked.top3 + tracked.top4_10,
    },
    search: {
      average_position: gsc.avgPosition,
      clicks: gsc.clicks,
      clicks_delta: gsc.clicksDelta,
      clicks_series: gsc.clicksSeries,
      impressions: gsc.impressions,
      impressions_delta: gsc.impressionsDelta,
    },
    site_audit: item.siteAudit
      ? {
          errors: item.siteAudit.errors,
          health_score: item.siteAudit.healthScore,
          pages: item.siteAudit.pages,
          partial: item.siteAudit.partial,
          warnings: item.siteAudit.warnings,
        }
      : null,
  };
}

async function unreadAlerts(userId: string, projectIds: string[]) {
  const rows = await prisma.notification.groupBy({
    _count: { _all: true },
    by: ["projectId"],
    where: {
      legacyProjectQuarantinedAt: null,
      projectId: { in: projectIds },
      readAt: null,
      type: "alert_fired",
      userId,
      withdrawnAt: null,
    },
  });
  return new Map(rows.map((row) => [row.projectId, row._count._all]));
}

/**
 * One page of the caller's projects with stored metrics and source freshness. Membership is part
 * of the page query, so a project the caller has left cannot reach any later read.
 */
export async function listProjectSummaries(ctx: PersonalApiContext) {
  const now = new Date();
  const userId = ctx.auth.user.id;
  const limit = parseLimit(ctx.url, PROJECT_SUMMARY_PAGE, PROJECT_SUMMARY_PAGE);
  const cursor = decodeCursor(ctx.url.searchParams.get("cursor"), "prj");
  const rows = await prisma.project.findMany({
    orderBy: [{ createdAt: "desc" }, { publicId: "desc" }],
    select: {
      createdAt: true,
      defaultForUsers: { select: { id: true }, where: { id: userId } },
      domain: true,
      id: true,
      isSample: true,
      members: { select: { role: true }, where: { userId } },
      name: true,
      ownerId: true,
      publicId: true,
    },
    take: limit + 1,
    where: {
      members: { some: { userId } },
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: new Date(cursor.t) } },
              { createdAt: new Date(cursor.t), publicId: { lt: cursor.public_id } },
            ],
          }
        : {}),
    },
  });
  const { nextCursor, page } = splitPage(rows, limit, (project) =>
    encodeCursor(
      {
        publicId: requireApiPublicId(project.publicId, "prj"),
        timestamp: project.createdAt,
      },
      "prj",
    ),
  );
  // Membership can end between the filter and the nested read; drop such a row, never guess a role.
  const projects = page.flatMap((project) => {
    const role = project.members[0]?.role;
    return role ? [{ ...project, role }] : [];
  });
  const projectIds = projects.map(({ id }) => id);
  const [overviews, sources, unread] = await Promise.all([
    hydrateProjectsOverview(
      projects.map((project) => ({
        domain: trackedProjectDomain(project.domain) ?? "",
        isDefault: project.defaultForUsers.length > 0,
        isSample: project.isSample,
        name: project.name,
        publicId: asProjectRef(project.publicId),
        role: project.role,
      })),
      now,
    ),
    loadDataSources(projectIds, now),
    unreadAlerts(userId, projectIds),
  ]);
  const byPublicId = new Map(overviews.map((item) => [String(item.publicId), item]));
  const data = projects.flatMap((project) => {
    const item = byPublicId.get(project.publicId);
    if (!item) return [];
    return [
      {
        created_at: project.createdAt.toISOString(),
        data_sources: (sources.get(project.id) ?? []).map(dataSourceResource),
        domain: project.domain,
        domain_verified: item.domainVerified,
        id: requireApiPublicId(project.publicId, "prj"),
        is_default: item.isDefault,
        is_sample: item.isSample,
        metrics: metricsResource(item),
        name: project.name,
        role: project.role,
        unread_alert_count: unread.get(project.id) ?? 0,
      },
    ];
  });
  ctx.headers.set("Cache-Control", "private, no-store");
  return listResponse(data, nextCursor, { headers: ctx.headers });
}
