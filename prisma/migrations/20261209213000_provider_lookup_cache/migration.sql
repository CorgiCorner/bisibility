CREATE TABLE "provider_lookup_cache" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "projectId" TEXT,
    "module" TEXT,
    "value" JSONB NOT NULL,
    "storedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_lookup_cache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "provider_lookup_cache_key_key" ON "provider_lookup_cache"("key");
CREATE INDEX "provider_lookup_cache_projectId_expiresAt_idx" ON "provider_lookup_cache"("projectId", "expiresAt");
CREATE INDEX "provider_lookup_cache_expiresAt_idx" ON "provider_lookup_cache"("expiresAt");

ALTER TABLE "provider_lookup_cache" ADD CONSTRAINT "provider_lookup_cache_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
