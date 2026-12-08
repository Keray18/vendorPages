-- Integration table read by Privault. APPEND-ONLY: every save/submit is a new row.
CREATE TABLE IF NOT EXISTS vendor_registration_submissions (
  id                      BIGSERIAL PRIMARY KEY,
  registration_reference  TEXT        NOT NULL,
  legal_company_name      TEXT        NOT NULL,
  business_email          TEXT        NOT NULL,
  status       TEXT        NOT NULL,          -- draft | pending | being_assessed | active | suspended | termination_in_progress | terminated (migration 007)
  submission_time         TIMESTAMPTZ NOT NULL DEFAULT now(),
  trade_name              TEXT,
  registered_address      TEXT,
  country                 TEXT,
  contact_person          TEXT,
  business_phone          TEXT,
  pan                     TEXT,
  gstin                   TEXT,
  cin                     TEXT,
  website                 TEXT,
  services_provided       TEXT,
  data_relationship       TEXT,
  data_categories         TEXT,
  processing_locations    TEXT,
  evidence_references     TEXT
);
CREATE INDEX IF NOT EXISTS vrs_ref_idx ON vendor_registration_submissions (registration_reference, id DESC);

-- Invitation manifest. Only sha256(key) is stored, never the key.
CREATE TABLE IF NOT EXISTS vendor_invitations (
  registration_reference  TEXT PRIMARY KEY,               -- REG-2026-0001
  key_sha256              TEXT,                          
  invited_email           TEXT NOT NULL,
  invited_name            TEXT NOT NULL,
  dpo_registration_id     TEXT,                           -- exempts Indian vendors from PAN/GSTIN/CIN
  state                   TEXT NOT NULL DEFAULT 'open'
    CHECK (state IN ('open','submitted','corrections_requested','verified','rejected')),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vendor_form_sessions (
  token_sha256            TEXT PRIMARY KEY,
  registration_reference  TEXT NOT NULL REFERENCES vendor_invitations,
  expires_at              TIMESTAMPTZ NOT NULL
);

-- existing databases: key is no longer required
ALTER TABLE vendor_invitations ALTER COLUMN key_sha256 DROP NOT NULL;
