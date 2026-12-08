# Questionnaire vendor-reference fix: report

Scope: `X:\work\RegistrationForm` only. Nothing in Privault was touched. No destructive SQL was run against the
real `vendor` database; the only commands run against it were read-only `SELECT`s.

## 1. Confirmed root cause

The 30 rows Privault rejected were written by a **stale server process**, not by the current code.

Evidence (read-only inspection of the real `vendor` DB and the running processes):

| Fact | Value |
|---|---|
| `questionnaire_submissions` | 1 row, `submission_id=1`, `vendor_reference = NULL`, status `submitted` |
| `questionnaire_answers` | 30 rows, `answer_id` 1–30, all belonging to submission 1 |
| `vendor_registration_submissions` | `REG-2026-0001`, "Sample Bank Services Pvt Ltd", Banking & Financial Services, `submitted` |
| Server on port 5002 | process started **12:07:21** (`node --env-file=.env index.js`, no watch mode) |
| `server/questionnaire/routes.js` | last modified **12:16:09**, after the server started |
| Probe: `POST /api/q/university` with no reference to the running server | **422** (answer validation). Current code returns **400** for a missing reference |

So the running server still had the earlier "no reference" version of the questionnaire route in memory. That
version accepted a submission with no reference. The current `routes.js` cannot do that.

It could happen silently because the database allowed it: `questionnaire_submissions.vendor_reference` is nullable
(kept nullable for older anonymous rows) and nothing checked it on insert.

## 2. Findings per layer

**Frontend** (`client/src/Questionnaire.jsx`): correct. The vendor must enter a reference before any question loads
(`load(refInput.trim().toUpperCase())`); the reference is only stored in state after the server accepts it; it
cannot be edited afterwards (the entry form is replaced by the questionnaire); the vendor name is shown; the same
validated value is sent on submit. It does not read the reference from `localStorage` or history. Change made: the
reference is now also shown in the page header.

**Backend** (`server/questionnaire/routes.js`): the current code validates in this order: industry slug, reference
present and well-formed (400), reference exists in `vendor_registration_submissions` (404), registration status
`submitted` (409), registration industry equals the page industry (409), published definition exists, not already
submitted (409), all answers valid (422). The insert uses the **server-resolved** reference. Added: the reference is
trimmed and upper-cased on the server, for both GET and POST.

**Database**: no foreign key is possible from `questionnaire_submissions.vendor_reference` to the registration
table, because registration rows are append-only and a reference appears on several rows (draft, then submitted),
so it is not unique there. The check therefore has to be a trigger (section 4).

## 3. Reference validation rules (server)

1. Present, a string, matches `REG-YYYY-NNNN`, after trim and upper-case.
2. Exists in `vendor_registration_submissions` (latest row for that reference is authoritative).
3. That latest row is `submitted`.
4. Its industry label maps to a known industry, and that equals the industry of the page being used.
5. A published questionnaire definition exists for that industry; the submission stores that definition's id and
   version (the client never chooses the version).
6. No earlier final submission for the reference (unique index `qsub_one_final`, plus an advisory lock so two
   simultaneous clicks cannot both succeed).

Any failure returns 4xx and stores nothing. The submission and its 30 answers are written in one transaction.

## 4. Changes made

| File | Change |
|---|---|
| `server/migrations/003_reference_guard.sql` (new) | `BEFORE INSERT` trigger `qsub_require_registration` on `questionnaire_submissions`: a `submitted` row must have a non-blank reference that exists in the registration table, whose latest row is `submitted`, and whose industry matches the questionnaire's industry. Applies to new rows only; nothing is rewritten. Re-runnable. |
| `server/questionnaire/routes.js` | Server-side trim/upper-case; uses the resolved reference for the response and the insert. |
| `client/src/Questionnaire.jsx` | Shows the reference in the header. |
| `server/questionnaire/questionnaire.db.test.js` | Applies 003; 5 new tests (section 6). |

Not changed: the views, the column names, the append-only triggers (none were removed or disabled in the product
code; the one test that simulates a legacy row disables only the new trigger inside a throwaway database).

## 5. Schema relationships (actual)

```
questionnaire_definitions (questionnaire_id PK, industry, version, status)
   └─< questionnaire_questions (questionnaire_id, question_id)  PK/unique
   └─< questionnaire_submissions (submission_id PK, vendor_reference, questionnaire_id FK, questionnaire_version,
          submission_status, submitted_at)        -- UNIQUE (submission_id, questionnaire_id)
              └─< questionnaire_answers (answer_id BIGSERIAL PK, submission_id, questionnaire_id, question_id,
                     response, explanation)
                     FK (submission_id, questionnaire_id) -> questionnaire_submissions
                     FK (questionnaire_id, question_id)   -> questionnaire_questions
                     UNIQUE (submission_id, question_id)
vendor_registration_submissions (id PK, registration_reference, ...)   -- linked by value, enforced by trigger 003
```

`vendor_reference` is linked to the registration by value, not by a foreign key (see section 2).

## 6. View contract (`vendor_questionnaire_responses`)

Unchanged. Columns: `answer_id, submission_id, vendor_reference, questionnaire_id, questionnaire_version, industry,
submission_status, submitted_at, question_id, origin, category, criticality, response_type, display_order,
scoring_metadata (weight, expected_response, control_domain), applicability, response, explanation`.
Only `submitted` submissions appear. `answer_id` is a `BIGSERIAL`, so ids only increase. To list the exact column types:
`SELECT column_name, data_type FROM information_schema.columns WHERE table_name='vendor_questionnaire_responses' ORDER BY ordinal_position;`

## 7. Tests executed (all actually run)

| Suite | Result |
|---|---|
| Unit tests (`node --test`) | 31 passed, 0 failed (17 DB tests skipped when no test DB is configured) |
| DB tests on a throwaway database `vendor_test` (created, migrated, dropped) | **17 / 17 passed** |
| Client production build (`vite build`) | succeeds |

New regression tests: reference trimmed/case-normalised and all 30 answers carry the same reference; missing/null/blank/
unknown/garbage references all return 4xx and create no submission; the database itself rejects null, blank,
unknown, unsubmitted and wrong-industry references; an interrupted transaction leaves no orphan submission (and the
vendor can still submit afterwards); a legacy reference-less row stays isolated while new answer ids keep
increasing consecutively. Already covered by earlier tests: valid reference, other-industry page, duplicate final
submission, concurrent submits, 30-row storage, view output, reload of a submitted questionnaire.

Not applicable as written: "invalid questionnaire version". The client never sends a version; the server picks the
published one, so there is nothing to validate.

## 8. Live end-to-end result

Run with the real `server/index.js` (Express) on port 5099 against real PostgreSQL, using a throwaway database
`vendor_e2e` that was created and dropped by the script, and real HTTP calls: registration submitted and a reference
returned; questionnaire opened by reference; missing, blank and unknown references and the wrong industry page
refused; submit without a reference refused with nothing stored; submit with a padded, lower-case reference
accepted (201); `vendor_questionnaire_responses` returned `REG-2026-0001` with 30 rows, industry
`BANKING_FINANCIAL_SERVICES`; duplicate submit refused (409); reload shows "submitted". **All checks passed.**

Limit of that claim: the React UI was **not** driven in a browser. The client was only compiled. A manual browser pass is still needed.

## 9. The 30 historical rows

`submission_id = 1` / `answer_id` 1–30 have `vendor_reference = NULL`. Nothing in the database ties them to a
registration (no email, no name, no invitation), so they cannot be attributed to a vendor with authoritative
evidence. The only circumstantial link is that `REG-2026-0001` is the only registration, but that is a guess, so
**they were not rewritten or deleted**. They remain as invalid historical test records. Privault already lists them as
rejected; that list is on the Privault side and is not changed here.

Optional cleanup for this disposable development database. **Not run; needs the owner's approval.** It keeps the ids
moving forward (no `RESTART IDENTITY`), so Privault's checkpoint at answer id 30 stays valid and new rows get 31+:

```sql
BEGIN;
ALTER TABLE questionnaire_answers     DISABLE TRIGGER qans_no_change;
ALTER TABLE questionnaire_submissions DISABLE TRIGGER qsub_no_change;
DELETE FROM questionnaire_answers     WHERE submission_id IN (SELECT submission_id FROM questionnaire_submissions WHERE vendor_reference IS NULL);
DELETE FROM questionnaire_submissions WHERE vendor_reference IS NULL;
ALTER TABLE questionnaire_answers     ENABLE TRIGGER qans_no_change;
ALTER TABLE questionnaire_submissions ENABLE TRIGGER qsub_no_change;
COMMIT;
```

## 10. What the owner must do

1. **Restart the server.** Stop the running `node index.js` (Ctrl+C in its terminal) and start it again with
   `npm start` in `server`, or use `npm run dev` if it watches files. A server started before the latest edit
   keeps running the old code. Restart the Vite client too.
2. **Apply migration 003** in pgAdmin: paste the contents of `server/migrations/003_reference_guard.sql` and run it. Without it,
   the code fix still works, but the database guard is missing.
3. Submit the questionnaire again for `REG-2026-0001` (the old reference-less row does not count as a submission
   for that reference), then press **Sync now** in Privault. The new answer ids will be 31–60.
4. Do **not** use `TRUNCATE ... RESTART IDENTITY` on the questionnaire tables while Privault is connected.

## 11. Remaining limitations

- Anyone who knows a valid submitted reference can fill in that vendor's questionnaire. This is by design, because the
  project deliberately has no tokens or keys. It means "belongs to that vendor" is proven by knowing the reference, not by authentication.
- The registration-to-questionnaire link cannot be a foreign key (section 2); it is enforced by the trigger and by the API.
- Privault-side behaviour (its rejected-rows list, its stored checkpoint) was not inspected or changed.
- The React flow has not been exercised in a browser.
