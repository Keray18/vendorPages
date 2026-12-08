-- Run in pgAdmin: Query Tool on the "vendor" database. Safe to run more than once.
-- It also works on a fresh database, so there is no need to run schema.sql first.

DO $$
DECLARE
  c text;
BEGIN
  -- 1. The table Privault reads. Created only if missing.
  CREATE TABLE IF NOT EXISTS vendor_registration_submissions (
    id                      BIGSERIAL PRIMARY KEY,
    registration_reference  TEXT        NOT NULL,
    legal_company_name      TEXT        NOT NULL,
    business_email          TEXT        NOT NULL,
    status       TEXT        NOT NULL,
    submission_time         TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- 2. Add any of the 14 editable columns that are missing.
  FOREACH c IN ARRAY ARRAY[
    'trade_name','industry','registered_address','country','contact_person','business_phone',
    'pan','gstin','cin','website','services_provided','data_relationship',
    'data_categories','processing_locations','evidence_references']
  LOOP
    EXECUTE format('ALTER TABLE vendor_registration_submissions ADD COLUMN IF NOT EXISTS %I TEXT', c);
    -- 3. Every field is capped at 2000 characters (NOT VALID = existing rows are not re-checked).
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vrs_len_' || c) THEN
      EXECUTE format('ALTER TABLE vendor_registration_submissions ADD CONSTRAINT %I CHECK (char_length(%I) <= 2000) NOT VALID',
                     'vrs_len_' || c, c);
    END IF;
  END LOOP;

  -- Industry must be one of the five listed values.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vrs_industry_chk') THEN
    ALTER TABLE vendor_registration_submissions ADD CONSTRAINT vrs_industry_chk CHECK (industry IN (
      'University','Banking & Financial Services','Healthcare & Pharmaceuticals','IT & Technology','E-commerce & Retail')) NOT VALID;
  END IF;

  -- 4. Status can only be draft or submitted.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vrs_status_chk') THEN
    ALTER TABLE vendor_registration_submissions
      ADD CONSTRAINT vrs_status_chk CHECK (status IN ('draft','submitted')) NOT VALID;
  END IF;
END $$;

-- 5. Fast "latest row for this reference" lookups.
CREATE INDEX IF NOT EXISTS vrs_ref_idx ON vendor_registration_submissions (registration_reference, id DESC);

-- 6. (Removed) The append-only trigger was dropped in 004_remove_append_only.sql; rows may be updated or deleted.

-- 7. Numbers for the references: REG-2026-0001, REG-2026-0002, ...
CREATE SEQUENCE IF NOT EXISTS vendor_reg_seq;

-- 8. Check the result: lists all columns of the table.
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'vendor_registration_submissions' ORDER BY ordinal_position;
