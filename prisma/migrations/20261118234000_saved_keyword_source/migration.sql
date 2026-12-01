CREATE TYPE "SavedKeywordSource" AS ENUM ('manual', 'agent_suggested');

ALTER TABLE "saved_keywords" ADD COLUMN "source" "SavedKeywordSource" NOT NULL DEFAULT 'manual';
