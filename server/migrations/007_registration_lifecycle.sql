-- 007: registration lifecycle.
--   draft  -> pending          (vendor submits the registration form)
--   pending -> being_assessed  (vendor submits the questionnaire; done by the trigger below)
--   being_assessed -> active | suspended | termination_in_progress | terminated   (set by the IT team)
-- Run once in pgAdmin on the "vendor" database, after 001-006. Safe to run more than once.

-- 1. Replace the old draft/submitted check (it would block the new values).
ALTER TABLE vendor_registration_submissions DROP CONSTRAINT IF EXISTS vrs_status_chk;

-- 2. Existing 'submitted' rows: being_assessed if they already sent the questionnaire, otherwise pending.
UPDATE vendor_registration_submissions r
   SET status = CASE WHEN EXISTS (SELECT 1 FROM questionnaire_submissions s
                                   WHERE s.vendor_reference = r.registration_reference
                                     AND s.submission_status = 'submitted')
                     THEN 'being_assessed' ELSE 'pending' END
 WHERE status = 'submitted';

ALTER TABLE vendor_registration_submissions ADD CONSTRAINT vrs_status_chk CHECK (status IN (
  'draft','pending','being_assessed','active','suspended','termination_in_progress','terminated')) NOT VALID;

-- 3. A questionnaire can only be submitted while the registration is 'pending' (replaces the 003 rule).
CREATE OR REPLACE FUNCTION q_require_registration() RETURNS trigger AS $$
DECLARE
  reg_industry TEXT;
  reg_status   TEXT;
  def_industry TEXT;
  expected     TEXT;
BEGIN
  IF NEW.submission_status <> 'submitted' THEN RETURN NEW; END IF;

  IF NEW.vendor_reference IS NULL OR btrim(NEW.vendor_reference) = '' THEN
    RAISE EXCEPTION 'a submitted questionnaire needs a registration reference' USING ERRCODE = '23514';
  END IF;

  SELECT status, industry INTO reg_status, reg_industry
    FROM vendor_registration_submissions
   WHERE registration_reference = NEW.vendor_reference
   ORDER BY id DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'registration reference % does not exist', NEW.vendor_reference USING ERRCODE = '23503';
  END IF;
  IF reg_status <> 'pending' THEN
    RAISE EXCEPTION 'registration % is not pending (status %)', NEW.vendor_reference, reg_status USING ERRCODE = '23514';
  END IF;

  SELECT industry INTO def_industry FROM questionnaire_definitions WHERE questionnaire_id = NEW.questionnaire_id;
  expected := CASE reg_industry
       WHEN 'University'                       THEN 'UNIVERSITY'
       WHEN 'Banking & Financial Services'     THEN 'BANKING_FINANCIAL_SERVICES'
       WHEN 'Healthcare & Pharmaceuticals'     THEN 'HEALTHCARE_PHARMACEUTICALS'
       WHEN 'IT & Technology'                  THEN 'IT_TECHNOLOGY'
       WHEN 'E-commerce & Retail'              THEN 'ECOMMERCE_RETAIL' END;
  IF def_industry IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'questionnaire industry % does not match the registration industry %', def_industry, reg_industry
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS qsub_require_registration ON questionnaire_submissions;
CREATE TRIGGER qsub_require_registration BEFORE INSERT ON questionnaire_submissions
  FOR EACH ROW EXECUTE FUNCTION q_require_registration();

-- 4. Submitting the questionnaire moves the registration from pending to being_assessed,
--    in the same transaction, whichever process writes the submission.
CREATE OR REPLACE FUNCTION q_mark_being_assessed() RETURNS trigger AS $$
BEGIN
  IF NEW.submission_status = 'submitted' THEN
    UPDATE vendor_registration_submissions
       SET status = 'being_assessed'
     WHERE registration_reference = NEW.vendor_reference AND status = 'pending';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS qsub_mark_being_assessed ON questionnaire_submissions;
CREATE TRIGGER qsub_mark_being_assessed AFTER INSERT ON questionnaire_submissions
  FOR EACH ROW EXECUTE FUNCTION q_mark_being_assessed();

-- 5. Check: how many registrations are in each status.
SELECT status, count(*) FROM vendor_registration_submissions GROUP BY status ORDER BY status;
