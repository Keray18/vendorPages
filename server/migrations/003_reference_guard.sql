-- 003: a final questionnaire submission can only be stored for a verified registration reference.
-- Re-runnable. Safe on a live database: it only checks NEW rows, so it never changes or deletes history.
--
-- Why: a server running older code once stored a submission with an empty vendor_reference, and Privault
-- (which matches answers to vendors by reference only) rejected all 30 answers. This makes the database
-- refuse such a row no matter which server process tries to write it.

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

  -- latest registration row for that reference (registration rows are append-only)
  SELECT status, industry INTO reg_status, reg_industry
    FROM vendor_registration_submissions
   WHERE registration_reference = NEW.vendor_reference
   ORDER BY id DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'registration reference % does not exist', NEW.vendor_reference USING ERRCODE = '23503';
  END IF;
  IF reg_status <> 'submitted' THEN
    RAISE EXCEPTION 'registration % has not been submitted', NEW.vendor_reference USING ERRCODE = '23514';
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
