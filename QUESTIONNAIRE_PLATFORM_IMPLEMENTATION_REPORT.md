# Vendor Due Diligence Questionnaire: Implementation Report

## 1. Summary

> **Current state (latest change): the registration reference is back as a typed field.** Each industry page first asks the vendor for the registration reference (for example REG-2026-0003, which can be put in the invitation email). The server checks it exists, belongs to a submitted registration and matches the page industry; the questionnaire then opens with the vendor name shown. Submissions store the reference in `vendor_reference`, and each reference can submit once. There is still no draft saving and no token or key. Anyone who knows or guesses a reference can submit for that vendor (see section 10).


A vendor-facing questionnaire was added to the existing `RegistrationForm` project as a **separate feature with its own tables in the same `vendor` database**. Registration code and tables are unchanged.

Design decision (requested): **one public page per industry, no tokens, keys or generated links**, like the registration form. The vendor opens its industry page, types its registration reference, answers, and submits. Privault reads the answers through read-only views.

The portal collects answers only. It does not score risk, approve vendors or present answers as verified.

## 2. Architecture

```
Vendor browser --> /university (React)  --> GET/POST /api/q/university --> Express --> PostgreSQL (vendor)
Privault (SELECT-only role) --> vendor_questionnaire_submissions, vendor_questionnaire_responses
```

| Part | Location |
|---|---|
| Catalogue | `server/questionnaire/catalogue.js` |
| Industry identifiers and URL slugs | `server/questionnaire/industries.js` |
| Validation rules (pure) | `server/questionnaire/logic.js` |
| API | `server/questionnaire/routes.js` (mounted at `/api/q`) |
| Seeding | `server/questionnaire/seed.js`, `npm run seed:questionnaire` |
| SQL | `server/migrations/002_questionnaire.sql` |
| UI | `client/src/Questionnaire.jsx`, `client/src/questionnaire.css`, routed in `client/src/main.jsx` |

**Reused:** Express app, `pg` pool, `.env` loading, error-wrapper pattern, append-only trigger pattern, Vite proxy, and the registration table (read-only) for the vendor's name, industry and submitted status. The registration invitation tables from the first registration design are not used.

## 3. Industries and URLs

| Identifier | Page | Registration label |
|---|---|---|
| `UNIVERSITY` | `/university` | University |
| `BANKING_FINANCIAL_SERVICES` | `/banking-financial-services` | Banking & Financial Services |
| `HEALTHCARE_PHARMACEUTICALS` | `/healthcare-pharmaceuticals` | Healthcare & Pharmaceuticals |
| `IT_TECHNOLOGY` | `/it-technology` | IT & Technology |
| `ECOMMERCE_RETAIL` | `/ecommerce-retail` | E-commerce & Retail |

The vendor cannot pick an easier questionnaire: the server compares the page's industry with the industry in the vendor's own **submitted registration**. A mismatch is refused (and names the correct page). A missing or unrecognised registration industry returns `CONFIG_ERROR`; an unknown page returns `UNKNOWN_INDUSTRY`. Nothing is guessed.

## 4. Questionnaire catalogue (version 1)

Each questionnaire is 22 baseline questions (`BAS-001`..`BAS-022`, 8 sections) plus 8 industry questions (`UNI-`, `BFS-`, `HCP-`, `ITT-`, `ECR-001..008`) = 30. Wording is exactly as specified; see `catalogue.js`.

Per question: stable ID, origin (`BASELINE|INDUSTRY|ORGANIZATION`), category, text, guidance, required, criticality (`LOW|MEDIUM|HIGH|CRITICAL`), response type, applicability, scoring metadata, display order. Questionnaire version is on the definition and copied onto every submission.

- Criticality values were assigned by the implementer and need DPO review. Scoring metadata: `{"weight":1|2|3|5,"expected_response":"YES","control_domain":"<category>"}`. Metadata only; no score is computed.
- Applicability: `null` or `{"question_id","in"|"not_in":[...]}`. In v1, `BAS-012` applies unless `BAS-011` is Not Applicable, and `BAS-019` unless `BAS-018` is.
- Responses `YES|NO|PARTIAL|NA`. Not Applicable needs a reason (3+ chars). A CRITICAL question answered No or Partially needs a justification (10+ chars). Optional comment on any answer (max 2000).
- No file upload. Evidence can be added later as a table keyed by `(questionnaire_id, question_id)`.

## 5. Versioning

Definitions are `(industry, version)` with status `draft -> published -> retired`. Questions of a published definition are immutable (trigger). To change anything, publish a new version. A vendor who has started stays pinned to the version of their latest submission; new vendors get the latest published version. Organisation extensions are added as new versions with `ORG-` IDs (origin `ORGANIZATION`); global IDs are never reused.

## 6. Database schema (`002_questionnaire.sql`, idempotent, PostgreSQL 13+)

| Table | Purpose | Mutable? |
|---|---|---|
| `questionnaire_definitions` | industry, version, title, status | status only, forward |
| `questionnaire_questions` | all questions per definition | only while `draft` |
| `questionnaire_submissions` | one row per submission: `vendor_reference` (nullable, currently NULL), pinned `questionnaire_id`/`questionnaire_version`, status, times | **append-only** |
| `questionnaire_answers` | one row per question per submission | **append-only** |

Constraints: CHECKs on every enumeration; composite FKs answer to submission `(submission_id, questionnaire_id)` and to question `(questionnaire_id, question_id)`; unique `(submission_id, question_id)`; a partial unique index allowing one final submission per `vendor_reference`; indexes on `(vendor_reference, submission_id DESC)`. `vendor_reference` is validated against the registration table by the API (no FK, because that table is append-only history and not unique per reference).

The script first removes tables of an earlier invitation-link design if they exist, which deletes any test questionnaire submissions made with that design.

## 7. API

| Endpoint | Purpose |
|---|---|
| `GET /api/q/:industry?reference=REG-2026-0001` | Checks the reference, returns vendor name, state (`open` or `submitted`) and the questions of the latest published version. |
| `POST /api/q/:industry` `{reference, answers: {QID: {response, explanation}}}` | Validate and insert the final submission; `409 already_submitted` on a repeat. |

Statuses: `200`, `201`, `400` bad reference format, `404` unknown page or reference, `409` registration not submitted / wrong industry page / `already_submitted`, `422` `{errors: {QID: message}}` or `CONFIG_ERROR`, `429` rate limited.

## 8. Vendor flow

1. Open the industry page (for example `/university`). Enter the registration reference. The browser remembers it, so a returning vendor resumes automatically.
2. Server checks the reference, status and industry, pins the version and returns baseline + industry sections.
3. Section-by-section answering with Previous / Next / Save draft; earlier sections stay reachable.
4. Review screen lists per-section completion and anything outstanding; Submit is enabled when nothing is outstanding.
5. Server validates and stores; the page shows an acknowledgement and is read-only afterwards.

UI: industry-themed gradient header with progress ring and bar, section stepper, colour-coded segmented answer buttons (real radio inputs, keyboard and screen-reader friendly), criticality tags, conditional comment boxes, sticky footer, responsive (stepper becomes a horizontal strip), reduced-motion support, no emojis.

## 9. Validation (server-side, authoritative)

Page industry, reference format, registration exists and is submitted, registration industry equals page industry, pinned version, question IDs belong to that questionnaire (other-industry IDs rejected), allowed responses, mandatory questions, applicability (answers to non-applicable questions are ignored), N/A reason, critical justification, explanation type and length, request size (200 KB), already-submitted state and duplicate or concurrent final submits (advisory lock plus unique index).

## 10. Security: deliberate trade-offs

**With the reference removed, nobody is identified at all: anyone who opens an industry page can submit, any number of times, and nothing links a submission to a vendor.** Privault cannot attribute these answers to a registered vendor until identification is added back.

Previous design (removed):

No tokens, keys or generated links, by request. Consequences:

- **Whoever knows a registration reference can open, save and submit that vendor's questionnaire.** References are sequential (`REG-2026-0001`) and therefore guessable. The server limits this to submitted registrations on the matching industry page and allows one final submission, but it does not authenticate the vendor.
- This is acceptable for a local prototype and is **not suitable for a deployed system** without adding access control (for example a per-vendor link token or a one-time code emailed to the registered address).
- A saved draft or the submitted answers can be read by anyone who enters the reference.

Controls that remain: parameterised queries, bounded request size, per-IP rate limit (120/minute, in memory), safe error messages, no answer data in logs, append-only history, transactions, read-only Privault account limited to two views. No cookies are used, so there is no CSRF surface. HTTPS is the deployment's responsibility. The server must be configured with the page route rewrite (single-page app fallback) in production so `/university` etc. serve the app.

## 11. Privault read-only integration contract

Create the account with the commented block at the end of `002_questionnaire.sql`; map Privault to these views only.

**`vendor_questionnaire_submissions`** (final submissions only): `submission_id bigint`, `vendor_reference text`, `questionnaire_id bigint`, `questionnaire_version integer`, `industry text`, `submission_status text` (`submitted`), `submitted_at timestamptz`, `answer_count bigint`. None nullable.

**`vendor_questionnaire_responses`** (one row per answer; order by `submission_id, display_order`): `answer_id bigint`, `submission_id`, `vendor_reference`, `questionnaire_id`, `questionnaire_version`, `industry`, `submission_status`, `submitted_at` (as above), `question_id text`, `origin text`, `category text`, `criticality text`, `response_type text`, `display_order integer`, `scoring_metadata jsonb`, `applicability jsonb` (**nullable**), `response text` (`YES|NO|PARTIAL|NA`), `explanation text` (**nullable**).

- Association key (when identification returns): `vendor_reference` (registration reference), never the email. 
- Incremental sync: `submission_id` only grows. Fetch `WHERE submission_id > :last ORDER BY submission_id`, re-reading a small window (for example the last 100 ids) and de-duplicating, because sequences can commit slightly out of order. A submission and its answers are written in one transaction, so a visible submission is complete.
- Explainable scoring inputs per answer: response, explanation, criticality, `scoring_metadata.weight`, `expected_response`, `control_domain`, applicability, questionnaire version.
- Not Applicable answers carry the vendor's reason in `explanation`.

## 11a. Setup

1. pgAdmin on `vendor`: run `001_vendor_form.sql`, then `002_questionnaire.sql`.
2. `cd server && npm run seed:questionnaire` (publishes version 1 for all five industries).
3. Optionally set `ORG_NAME` in `server/.env` (shown in the header).
4. Start server and client; open `http://localhost:5173/university` (or another industry page). The vendor needs a submitted registration with the same industry.

## 12. Tests

Run: `cd server && npm test`.

| Suite | Result in this session |
|---|---|
| `validate.test.js` (registration rules, 14) | passed |
| `questionnaire/questionnaire.test.js` (17: catalogue shape for all five industries, slugs, industry mapping, validation rules) | 17 passed |
| `questionnaire/questionnaire.db.test.js` (12, real PostgreSQL) | 12 passed on a throwaway database `vendor_test`, created and dropped. The `vendor` database was not used. |

The database suite covers: each industry page returns baseline + its own questions; unknown page and unknown/missing registration industry give controlled errors; bad, missing, unsubmitted and wrong-industry references are refused; draft, mandatory missing, invalid answer, other-industry IDs, valid Not Applicable, critical justification; duplicate and concurrent final submissions (exactly one succeeds); stored rows and version correct; submitted answers unchanged and unalterable; published questions frozen and a started questionnaire stays on its version; the migration re-runs cleanly; the read-only role reads the views and is refused INSERT/UPDATE/DELETE and base-table reads. Without `TEST_DATABASE_URL` these 12 are skipped.

**Not tested:** the React UI has no automated tests and was only compiled (`vite build`); it has not been exercised in a browser. Accessibility has not been audited with assistive technology.

## 13. Files

Added: `server/questionnaire/{industries,catalogue,logic,routes,seed}.js`, `server/questionnaire/questionnaire.test.js`, `server/questionnaire/questionnaire.db.test.js`, `server/scripts/seed-questionnaire.js`, `server/migrations/002_questionnaire.sql`, `client/src/Questionnaire.jsx`, `client/src/questionnaire.css`, this report.
Modified: `server/index.js` (mounts `/api/q`), `server/package.json` (seed script), `server/.env.example` (`ORG_NAME`), `client/src/main.jsx` (routes industry pages).

## 14. Known limitations

- Vendors are identified only by a typed, guessable registration reference (see section 10). Not production-safe as is.
- No draft saving or resume.
- No evidence upload (phase 1); the model leaves room.
- Rate limiting is per process in memory.
- No organisation-extension UI; extensions are added through SQL as new versions.
- Criticality and weights are initial values for DPO review.
- Privault's risk scoring and approval workflow are out of scope.
