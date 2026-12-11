CREATE TABLE "project_overview_schedules" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "domainOverviewCadence" TEXT NOT NULL DEFAULT 'inherit',
    "backlinksCadence" TEXT NOT NULL DEFAULT 'off',
    "siteAuditCadence" TEXT NOT NULL DEFAULT 'off',
    "siteAuditMaxPages" INTEGER,
    "lastDomainOverviewAt" TIMESTAMP(3),
    "lastBacklinksAt" TIMESTAMP(3),
    "lastSiteAuditAt" TIMESTAMP(3),
    "lastStatus" TEXT,
    "lastErrorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "project_overview_schedules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "project_overview_metric_points" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organicTraffic" INTEGER,
    "organicKeywords" INTEGER,
    "domainRating" INTEGER,
    "referringDomains" INTEGER,
    "healthScore" INTEGER,

    CONSTRAINT "project_overview_metric_points_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "project_overview_schedules_projectId_key" ON "project_overview_schedules"("projectId");
CREATE INDEX "project_overview_metric_points_projectId_source_capturedAt_idx" ON "project_overview_metric_points"("projectId", "source", "capturedAt");

ALTER TABLE "project_overview_schedules" ADD CONSTRAINT "project_overview_schedules_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "project_overview_metric_points" ADD CONSTRAINT "project_overview_metric_points_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
