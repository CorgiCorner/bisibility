-- A second provider task for one check. Existing rows stay the first read.
ALTER TABLE "queued_rank_check_tasks" ADD COLUMN "readOrdinal" SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE "queued_rank_check_tasks" ADD COLUMN "firstReadTaskId" TEXT;
ALTER TABLE "queued_rank_check_tasks" ADD COLUMN "readSnapshot" JSONB;

DROP INDEX "queued_rank_check_tasks_rankCheckId_key";
CREATE UNIQUE INDEX "queued_rank_check_tasks_rankCheckId_readOrdinal_key" ON "queued_rank_check_tasks"("rankCheckId", "readOrdinal");

DROP INDEX "queued_rank_check_tasks_batchId_keywordId_key";
CREATE UNIQUE INDEX "queued_rank_check_tasks_batchId_keywordId_readOrdinal_key" ON "queued_rank_check_tasks"("batchId", "keywordId", "readOrdinal");

ALTER TABLE "queued_rank_check_batches" ADD COLUMN "parentBatchId" TEXT;
CREATE INDEX "queued_rank_check_batches_parentBatchId_idx" ON "queued_rank_check_batches"("parentBatchId");
ALTER TABLE "queued_rank_check_batches" ADD CONSTRAINT "queued_rank_check_batches_parentBatchId_fkey" FOREIGN KEY ("parentBatchId") REFERENCES "queued_rank_check_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
