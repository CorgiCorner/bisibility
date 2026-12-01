-- Batches prepared before the second read stay on one read, including after continue-as-new.
ALTER TABLE "queued_rank_check_batches" ADD COLUMN "secondReadAllowed" BOOLEAN NOT NULL DEFAULT false;
