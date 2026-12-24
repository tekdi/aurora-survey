-- ============================================
-- MIGRATION 004: Add columns used by the code but missing from 001
-- Survey Service
-- ============================================
-- SurveyMaster: rollout dates, target geography and academic years are
-- read and written by the survey APIs and the Excel import.
-- SurveyFileUploads: updatedBy is set when a file is deleted.
-- IF NOT EXISTS makes this safe on databases where the columns were
-- already added by hand.

BEGIN;

ALTER TABLE "SurveyMaster"
    ADD COLUMN IF NOT EXISTS "endDate" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "targetGeo" JSONB,
    ADD COLUMN IF NOT EXISTS "startDate" TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS "academicYear" JSONB;

ALTER TABLE "SurveyFileUploads"
    ADD COLUMN IF NOT EXISTS "updatedBy" UUID;

COMMIT;
