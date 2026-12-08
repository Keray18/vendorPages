-- Vendor due diligence questionnaire tables.
-- Run in pgAdmin (Query Tool, database "vendor"). Safe to run more than once.
-- Adds new tables only. Registration tables are not touched. Requires PostgreSQL 13+.

-- 0. Clean-up: an earlier design used invitation links. If those tables exist, remove them
--    (this deletes any questionnaire test submissions made with that old design).
DO $$
BEGIN
  IF to_regclass('questionnaire_invitations') IS NOT NULL THEN
    DROP VIEW  IF EXISTS vendor_questionnaire_responses;
    DROP VIEW  IF EXISTS vendor_questionnaire_submissions;
    DROP TABLE IF EXISTS questionnaire_answers;
    DROP TABLE IF EXISTS questionnaire_submissions;
    DROP TABLE IF EXISTS questionnaire_invitations;
  END IF;
END $$;

-- 1. Questionnaire definitions: one row per industry per version.
CREATE TABLE IF NOT EXISTS questionnaire_definitions (
  questionnaire_id  BIGSERIAL PRIMARY KEY,
  industry          TEXT NOT NULL CHECK (industry IN (
                      'UNIVERSITY','BANKING_FINANCIAL_SERVICES','HEALTHCARE_PHARMACEUTICALS',
                      'IT_TECHNOLOGY','ECOMMERCE_RETAIL')),
  version           INT  NOT NULL CHECK (version > 0),
  title             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at      TIMESTAMPTZ,
  UNIQUE (industry, version)
);

-- 2. Questions of each definition (baseline + industry questions are both stored here).
CREATE TABLE IF NOT EXISTS questionnaire_questions (
  questionnaire_id      BIGINT NOT NULL REFERENCES questionnaire_definitions,
  question_id           TEXT   NOT NULL,                 -- stable ID, e.g. BAS-008, BFS-001
  origin                TEXT   NOT NULL CHECK (origin IN ('BASELINE','INDUSTRY','ORGANIZATION')),
  category              TEXT   NOT NULL,                 -- control category / section title
  category_description  TEXT   NOT NULL DEFAULT '',
  question_text         TEXT   NOT NULL,
  guidance              TEXT,
  required              BOOLEAN NOT NULL DEFAULT TRUE,
  criticality           TEXT   NOT NULL CHECK (criticality IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  response_type         TEXT   NOT NULL DEFAULT 'YES_NO_PARTIAL_NA' CHECK (response_type IN ('YES_NO_PARTIAL_NA')),
  applicability         JSONB,                           -- NULL = always; {"question_id":"BAS-011","not_in":["NA"]}
  scoring_metadata      JSONB  NOT NULL DEFAULT '{}',    -- {"weight":5,"expected_response":"YES","control_domain":"..."}
  display_order         INT    NOT NULL,
  PRIMARY KEY (questionnaire_id, question_id),
  UNIQUE (questionnaire_id, display_order)
);

-- 3. Submissions: APPEND-ONLY. Every draft save and the final submit is a new row.
--    vendor_reference is the registration reference the vendor typed (REG-2026-0001). The column stays nullable only for
--    older anonymous rows; the API always sets it.
CREATE TABLE IF NOT EXISTS questionnaire_submissions (
  submission_id          BIGSERIAL PRIMARY KEY,           -- only grows; Privault reads by this
  vendor_reference       TEXT,
  questionnaire_id       BIGINT NOT NULL REFERENCES questionnaire_definitions,
  questionnaire_version  INT    NOT NULL,
  submission_status      TEXT   NOT NULL CHECK (submission_status IN ('draft','submitted')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  submitted_at           TIMESTAMPTZ,
  UNIQUE (submission_id, questionnaire_id),
  CHECK ((submission_status = 'submitted') = (submitted_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS qsub_vendor_idx ON questionnaire_submissions (vendor_reference, submission_id DESC);
-- A vendor can submit its questionnaire only once (NULL references from older anonymous rows are ignored).
CREATE UNIQUE INDEX IF NOT EXISTS qsub_one_final
  ON questionnaire_submissions (vendor_reference) WHERE submission_status = 'submitted';
-- Existing databases: make sure the column allows NULL for those older rows.
ALTER TABLE questionnaire_submissions ALTER COLUMN vendor_reference DROP NOT NULL;

-- 4. Answers: APPEND-ONLY, one row per question per submission.
CREATE TABLE IF NOT EXISTS questionnaire_answers (
  answer_id         BIGSERIAL PRIMARY KEY,
  submission_id     BIGINT NOT NULL,
  questionnaire_id  BIGINT NOT NULL,
  question_id       TEXT   NOT NULL,
  response          TEXT   NOT NULL CHECK (response IN ('YES','NO','PARTIAL','NA')),
  explanation       TEXT   CHECK (char_length(explanation) <= 2000),
  UNIQUE (submission_id, question_id),
  FOREIGN KEY (submission_id, questionnaire_id) REFERENCES questionnaire_submissions (submission_id, questionnaire_id),
  FOREIGN KEY (questionnaire_id, question_id)   REFERENCES questionnaire_questions (questionnaire_id, question_id)
);

-- 5. Immutability rules.
CREATE OR REPLACE FUNCTION q_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME;
END; $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS qsub_no_change ON questionnaire_submissions;
CREATE TRIGGER qsub_no_change BEFORE UPDATE OR DELETE ON questionnaire_submissions
  FOR EACH ROW EXECUTE FUNCTION q_append_only();
DROP TRIGGER IF EXISTS qans_no_change ON questionnaire_answers;
CREATE TRIGGER qans_no_change BEFORE UPDATE OR DELETE ON questionnaire_answers
  FOR EACH ROW EXECUTE FUNCTION q_append_only();

-- Questions can only change while their definition is still a draft.
CREATE OR REPLACE FUNCTION q_freeze_questions() RETURNS trigger AS $$
DECLARE s TEXT; qid BIGINT;
BEGIN
  IF TG_OP = 'DELETE' THEN qid := OLD.questionnaire_id; ELSE qid := NEW.questionnaire_id; END IF;
  SELECT status INTO s FROM questionnaire_definitions WHERE questionnaire_id = qid;
  IF s IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'questions of a % questionnaire are immutable; publish a new version instead', s;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS qq_freeze ON questionnaire_questions;
CREATE TRIGGER qq_freeze BEFORE INSERT OR UPDATE OR DELETE ON questionnaire_questions
  FOR EACH ROW EXECUTE FUNCTION q_freeze_questions();

-- Definitions: no deletes once published, industry/version never change, status only moves forward.
CREATE OR REPLACE FUNCTION q_guard_definition() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'a % questionnaire cannot be deleted', OLD.status; END IF;
    RETURN OLD;
  END IF;
  IF NEW.industry <> OLD.industry OR NEW.version <> OLD.version THEN
    RAISE EXCEPTION 'industry and version cannot change';
  END IF;
  IF (OLD.status = 'published' AND NEW.status = 'draft') OR (OLD.status = 'retired' AND NEW.status <> 'retired') THEN
    RAISE EXCEPTION 'status cannot move backwards';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS qdef_guard ON questionnaire_definitions;
CREATE TRIGGER qdef_guard BEFORE UPDATE OR DELETE ON questionnaire_definitions
  FOR EACH ROW EXECUTE FUNCTION q_guard_definition();

-- 6. Read-only projections for Privault. Final submissions only.
DROP VIEW IF EXISTS vendor_questionnaire_responses;
DROP VIEW IF EXISTS vendor_questionnaire_submissions;

CREATE VIEW vendor_questionnaire_submissions AS
SELECT s.submission_id, s.vendor_reference, s.questionnaire_id, s.questionnaire_version,
       d.industry, s.submission_status, s.submitted_at,
       (SELECT count(*) FROM questionnaire_answers a WHERE a.submission_id = s.submission_id) AS answer_count
FROM questionnaire_submissions s
JOIN questionnaire_definitions d USING (questionnaire_id)
WHERE s.submission_status = 'submitted';

CREATE VIEW vendor_questionnaire_responses AS
SELECT a.answer_id, s.submission_id, s.vendor_reference,
       s.questionnaire_id, s.questionnaire_version, d.industry,
       s.submission_status, s.submitted_at,
       q.question_id, q.origin, q.category, q.criticality, q.response_type,
       q.display_order, q.scoring_metadata, q.applicability,
       a.response, a.explanation
FROM questionnaire_answers a
JOIN questionnaire_submissions s ON s.submission_id = a.submission_id
JOIN questionnaire_definitions d ON d.questionnaire_id = s.questionnaire_id
JOIN questionnaire_questions   q ON q.questionnaire_id = a.questionnaire_id AND q.question_id = a.question_id
WHERE s.submission_status = 'submitted';

-- 7. Read-only account for Privault (optional). Replace the password, then uncomment and run.
-- CREATE ROLE privault_reader LOGIN PASSWORD 'REPLACE_WITH_A_STRONG_PASSWORD';
-- GRANT CONNECT ON DATABASE vendor TO privault_reader;
-- GRANT USAGE ON SCHEMA public TO privault_reader;
-- GRANT SELECT ON vendor_registration_submissions,
--                 vendor_questionnaire_submissions,
--                 vendor_questionnaire_responses TO privault_reader;

-- 8. Check: lists the new tables and views.
SELECT table_name, table_type FROM information_schema.tables
WHERE table_schema = 'public' AND (table_name LIKE 'questionnaire\_%' OR table_name LIKE 'vendor\_questionnaire\_%')
ORDER BY table_name;
