-- CreateTable
CREATE TABLE "search_analytics_ai_daily" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "searchType" TEXT NOT NULL DEFAULT 'web',
    "date" DATE NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "ctr" DOUBLE PRECISION NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "search_analytics_ai_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "search_analytics_ai_page_daily" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "property" TEXT NOT NULL,
    "searchType" TEXT NOT NULL DEFAULT 'web',
    "date" DATE NOT NULL,
    "page" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "clicks" INTEGER NOT NULL,
    "impressions" INTEGER NOT NULL,
    "ctr" DOUBLE PRECISION NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "search_analytics_ai_page_daily_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "search_analytics_ai_daily_partition_key" ON "search_analytics_ai_daily"("projectId", "property", "searchType", "date");

-- CreateIndex
CREATE UNIQUE INDEX "search_analytics_ai_page_daily_partition_key" ON "search_analytics_ai_page_daily"("projectId", "property", "searchType", "date", "keyHash");

-- CreateIndex
CREATE INDEX "search_analytics_ai_page_daily_drawer_idx" ON "search_analytics_ai_page_daily"("projectId", "property", "searchType", "keyHash", "date");

-- AddForeignKey
ALTER TABLE "search_analytics_ai_daily" ADD CONSTRAINT "search_analytics_ai_daily_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_analytics_ai_page_daily" ADD CONSTRAINT "search_analytics_ai_page_daily_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
