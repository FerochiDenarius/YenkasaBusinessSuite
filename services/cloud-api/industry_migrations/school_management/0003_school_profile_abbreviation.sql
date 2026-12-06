BEGIN;

ALTER TABLE public.school_profiles
  ADD COLUMN IF NOT EXISTS school_abbreviation VARCHAR(12) NOT NULL DEFAULT '';

COMMIT;
