-- 006: a registration reference belongs to one registration only.
-- Run once in pgAdmin on the "vendor" database. Safe to run more than once.
--
-- Why: the form only locked a reference whose newest row was exactly 'submitted'. After IT set ShopKart
-- (REG-2026-0102) to 'terminated', the browser that had registered ShopKart could submit again, and a row
-- named "test" was stored under REG-2026-0102. This makes the database refuse a new row for any reference
-- that already has a non-draft row, whichever server process writes it. IT's status UPDATEs are not affected.

CREATE OR REPLACE FUNCTION vrs_one_registration_per_reference() RETURNS trigger AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.registration_reference));
  IF EXISTS (SELECT 1 FROM vendor_registration_submissions
              WHERE registration_reference = NEW.registration_reference AND status <> 'draft') THEN
    RAISE EXCEPTION 'registration reference % is already in use', NEW.registration_reference
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS vrs_one_per_reference ON vendor_registration_submissions;
CREATE TRIGGER vrs_one_per_reference BEFORE INSERT ON vendor_registration_submissions
  FOR EACH ROW EXECUTE FUNCTION vrs_one_registration_per_reference();

-- Check: references that already have more than one non-draft row (should be none after the clean-up).
SELECT registration_reference, count(*) FROM vendor_registration_submissions
 WHERE status <> 'draft' GROUP BY 1 HAVING count(*) > 1;
