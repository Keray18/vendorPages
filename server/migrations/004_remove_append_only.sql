-- 004: vendor_registration_submissions is no longer append-only. Rows may now be updated or deleted.
-- Re-runnable. Questionnaire tables keep their own protections (002).
DROP TRIGGER IF EXISTS vrs_no_change ON vendor_registration_submissions;
DROP FUNCTION IF EXISTS vrs_append_only();
