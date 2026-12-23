-- Keep the latest organic results for each project, keyword and research market.
CREATE TABLE "keyword_serp_checks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "normalizedKeyword" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,
    "languageCode" TEXT NOT NULL,
    "results" JSONB NOT NULL,
    "provider" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "keyword_serp_checks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "keyword_serp_checks_project_keyword_market_key"
ON "keyword_serp_checks"("projectId", "normalizedKeyword", "countryCode", "languageCode");

ALTER TABLE "keyword_serp_checks" ADD CONSTRAINT "keyword_serp_checks_projectId_fkey"
FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
