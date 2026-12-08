// Database-backed lifecycle tests. They need a THROWAWAY PostgreSQL database (superuser access):
//   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/vendor_test npm test
// The test applies migrations 001 and 002, seeds the catalogue and creates (then drops) a read-only role.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import express from "express";
import pg from "pg";
import { questionnaireRouter } from "./routes.js";
import { seedQuestionnaires } from "./seed.js";
import { buildQuestions } from "./catalogue.js";
import { INDUSTRIES, INDUSTRY_IDS, slugOf } from "./industries.js";

const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : "set TEST_DATABASE_URL to a throwaway database to run these tests";
const sql = (f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");

let pool, server, base, readerPool;
let n = 0;
const ROLE = "q_reader_test";
const ROLE_PW = "t" + Math.random().toString(36).slice(2);

before(async () => {
  if (skip) return;
  pool = new pg.Pool({ connectionString: URL_ });
  await pool.query(sql("001_vendor_form.sql"));
  await pool.query(sql("002_questionnaire.sql"));
  await pool.query(sql("002_questionnaire.sql")); // must be re-runnable
  await pool.query(sql("003_reference_guard.sql"));
  await pool.query(sql("003_reference_guard.sql")); // must be re-runnable
  await pool.query(sql("007_registration_lifecycle.sql"));
  await pool.query(sql("007_registration_lifecycle.sql")); // must be re-runnable
  await seedQuestionnaires(pool);
  const app = express();
  app.use(express.json({ limit: "200kb" }));
  app.use("/api/q", questionnaireRouter(pool, { orgName: "Test Org" }));
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api/q`;
  await pool.query(`DROP ROLE IF EXISTS ${ROLE}`).catch(() => {});
  await pool.query(`CREATE ROLE ${ROLE} LOGIN PASSWORD '${ROLE_PW}'`);
  await pool.query(`GRANT SELECT ON vendor_questionnaire_submissions, vendor_questionnaire_responses TO ${ROLE}`);
  const u = new URL(URL_); u.username = ROLE; u.password = ROLE_PW;
  readerPool = new pg.Pool({ connectionString: u.toString() });
});

after(async () => {
  if (skip) return;
  await readerPool?.end();
  server?.close();
  await pool.query(`REVOKE ALL ON vendor_questionnaire_submissions, vendor_questionnaire_responses FROM ${ROLE}`).catch(() => {});
  await pool.query(`DROP ROLE IF EXISTS ${ROLE}`).catch(() => {});
  await pool.end();
});

async function registerVendor(industryLabel, status = "pending") {
  const ref = `REG-2026-${String(9000 + ++n)}`;
  await pool.query(
    `INSERT INTO vendor_registration_submissions (registration_reference, legal_company_name, business_email, status, industry)
     VALUES ($1,$2,$3,$4,$5)`, [ref, `Vendor ${n}`, `v${n}@example.com`, status, industryLabel]);
  return ref;
}
const load = (slug, ref) => fetch(`${base}/${slug}?reference=${encodeURIComponent(ref ?? "")}`);
const submit = (slug, reference, answers) => fetch(`${base}/${slug}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reference, answers }) });
const allYes = (industry) => Object.fromEntries(buildQuestions(industry).map((q) => [q.question_id, { response: "YES" }]));

for (const industry of INDUSTRY_IDS) {
  test(`/${slugOf(industry)}: vendor with matching reference gets baseline + industry questions`, { skip }, async () => {
    const ref = await registerVendor(INDUSTRIES[industry].label);
    const res = await load(slugOf(industry), ref);
    assert.equal(res.status, 200);
    const q = await res.json();
    assert.deepEqual(q.sections.flatMap((s) => s.questions.map((x) => x.question_id)), buildQuestions(industry).map((x) => x.question_id));
    assert.equal(q.industry, industry);
    assert.equal(q.version, 1);
    assert.equal(q.vendor_name, `Vendor ${n}`);
    assert.equal(q.state, "open");
  });
}

test("unknown industry page is a controlled error", { skip }, async () => {
  const ref = await registerVendor("University");
  const res = await load("mining", ref);
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, "UNKNOWN_INDUSTRY");
});

test("registration with unknown or missing industry is a controlled configuration error", { skip }, async () => {
  // The registration table's own CHECK normally blocks unknown labels; drop it to simulate a legacy row.
  await pool.query("ALTER TABLE vendor_registration_submissions DROP CONSTRAINT IF EXISTS vrs_industry_chk");
  for (const label of ["Mining", null]) {
    const ref = await registerVendor(label);
    const res = await load("university", ref);
    assert.equal(res.status, 422);
    assert.equal((await res.json()).error, "CONFIG_ERROR");
  }
});

test("missing, malformed, unknown, unsubmitted and wrong-industry references are refused", { skip }, async () => {
  assert.equal((await load("university", "")).status, 400);
  assert.equal((await load("university", "nonsense")).status, 400);
  assert.equal((await load("university", "REG-2026-0000")).status, 404);
  const draftOnly = await registerVendor("University", "draft");
  assert.equal((await load("university", draftOnly)).status, 409);
  // a registration IT has already moved on, without a questionnaire, cannot start one
  for (const s of ["being_assessed", "active", "suspended", "termination_in_progress", "terminated"]) {
    const closed = await registerVendor("University", s);
    const r = await load("university", closed);
    assert.equal(r.status, 409, s);
    assert.match((await r.json()).error, /no longer open/);
  }
  const bank = await registerVendor("Banking & Financial Services");
  const res = await load("university", bank);
  assert.equal(res.status, 409);
  assert.match((await res.json()).error, /banking-financial-services/);
  // submitting to the wrong page, or without a reference, stores nothing
  const count = async () => Number((await pool.query("SELECT count(*) FROM questionnaire_submissions")).rows[0].count);
  const before_ = await count();
  assert.equal((await submit("university", bank, allYes("UNIVERSITY"))).status, 409);
  assert.equal((await submit("university", undefined, allYes("UNIVERSITY"))).status, 400);
  assert.equal(await count(), before_);
});

test("submission: mandatory missing, invalid, other-industry IDs, valid N/A, critical justification, stored with reference", { skip }, async () => {
  const slug = "banking-financial-services";
  const ref = await registerVendor("Banking & Financial Services");
  let r = await submit(slug, ref, { "BAS-001": { response: "YES" } });
  assert.equal(r.status, 422);
  assert.ok((await r.json()).errors["BAS-002"]);
  r = await submit(slug, ref, { ...allYes("BANKING_FINANCIAL_SERVICES"), "BAS-001": { response: "MAYBE" } });
  assert.equal(r.status, 422);
  r = await submit(slug, ref, { ...allYes("BANKING_FINANCIAL_SERVICES"), "UNI-001": { response: "YES" } });
  assert.equal(r.status, 422);
  r = await submit(slug, ref, { ...allYes("BANKING_FINANCIAL_SERVICES"), "BAS-008": { response: "NO" } });
  assert.equal(r.status, 422);

  const answers = allYes("BANKING_FINANCIAL_SERVICES");
  answers["BAS-017"] = { response: "NA", explanation: "No backups held by us" };
  answers["BAS-008"] = { response: "PARTIAL", explanation: "MFA enforced for VPN, admins next quarter" };
  r = await submit(slug, ref, answers);
  assert.equal(r.status, 201);
  const id = (await r.json()).submission_id;

  const rows = (await pool.query("SELECT * FROM vendor_questionnaire_responses WHERE submission_id=$1 ORDER BY display_order", [id])).rows;
  assert.equal(rows.length, 30);
  assert.ok(rows.every((x) => x.questionnaire_version === 1 && x.industry === "BANKING_FINANCIAL_SERVICES" && x.vendor_reference === ref));
  const na = rows.find((x) => x.question_id === "BAS-017");
  assert.deepEqual([na.response, na.explanation], ["NA", "No backups held by us"]);
  assert.equal(rows.find((x) => x.question_id === "BAS-008").criticality, "CRITICAL");
  assert.equal(rows[0].scoring_metadata.expected_response, "YES");

  // submitting moved the registration from pending to being_assessed
  const status = async () => (await pool.query("SELECT status FROM vendor_registration_submissions WHERE registration_reference=$1", [ref])).rows[0].status;
  assert.equal(await status(), "being_assessed");

  // a second submission for the same reference is refused and the page reads as submitted
  assert.equal((await submit(slug, ref, answers)).status, 409);
  assert.equal((await (await load(slug, ref)).json()).state, "submitted");

  // after IT activates the vendor the page still reads as submitted
  await pool.query("UPDATE vendor_registration_submissions SET status='active' WHERE registration_reference=$1", [ref]);
  assert.equal((await (await load(slug, ref)).json()).state, "submitted");
  assert.equal((await submit(slug, ref, answers)).status, 409);

  // history is immutable
  const read = () => pool.query("SELECT answer_id, response, explanation FROM questionnaire_answers WHERE submission_id=$1 ORDER BY answer_id", [id]);
  const before_ = (await read()).rows;
  await assert.rejects(pool.query("UPDATE questionnaire_answers SET response='NO' WHERE submission_id=$1", [id]), /append-only/);
  await assert.rejects(pool.query("DELETE FROM questionnaire_submissions WHERE submission_id=$1", [id]), /append-only/);
  assert.deepEqual((await read()).rows, before_);
});

test("concurrent submits for one reference produce exactly one submission", { skip }, async () => {
  const ref = await registerVendor("University");
  const results = await Promise.all([1, 2, 3].map(() => submit("university", ref, allYes("UNIVERSITY"))));
  assert.deepEqual(results.map((x) => x.status).sort(), [201, 409, 409]);
});

test("published questions are frozen; new vendors get the latest version, earlier submissions stay on theirs", { skip }, async () => {
  await assert.rejects(pool.query("UPDATE questionnaire_questions SET question_text='changed' WHERE question_id='BAS-001'"), /immutable/);
  const ref1 = await registerVendor("E-commerce & Retail");
  const first = (await (await submit("ecommerce-retail", ref1, allYes("ECOMMERCE_RETAIL"))).json()).submission_id;
  const d = (await pool.query("INSERT INTO questionnaire_definitions (industry, version, title) VALUES ('ECOMMERCE_RETAIL', 2, 'v2') RETURNING questionnaire_id")).rows[0];
  await pool.query(`INSERT INTO questionnaire_questions (questionnaire_id, question_id, origin, category, question_text, criticality, display_order)
                    VALUES ($1,'BAS-001','BASELINE','Information Security Governance','Reworded?','HIGH',10)`, [d.questionnaire_id]);
  await pool.query("UPDATE questionnaire_definitions SET status='published', published_at=now() WHERE questionnaire_id=$1", [d.questionnaire_id]);
  const ref2 = await registerVendor("E-commerce & Retail");
  assert.equal((await (await load("ecommerce-retail", ref2)).json()).version, 2);
  const v = (await pool.query("SELECT questionnaire_version FROM questionnaire_submissions WHERE submission_id=$1", [first])).rows[0];
  assert.equal(v.questionnaire_version, 1);
});

test("reference is trimmed and case-normalised; every one of the 30 answers carries the same reference", { skip }, async () => {
  const ref = await registerVendor("IT & Technology");
  const r = await submit("it-technology", `  ${ref.toLowerCase()} \n`, allYes("IT_TECHNOLOGY"));
  assert.equal(r.status, 201);
  const rows = (await pool.query("SELECT DISTINCT vendor_reference, industry, submission_id FROM vendor_questionnaire_responses WHERE vendor_reference=$1", [ref])).rows;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].industry, "IT_TECHNOLOGY");
  assert.equal((await pool.query("SELECT count(*)::int n FROM vendor_questionnaire_responses WHERE vendor_reference=$1", [ref])).rows[0].n, 30);
  assert.equal((await load("it-technology", `  ${ref} `)).status, 200); // whitespace tolerated on load too
  assert.equal((await load("it-technology", "   ")).status, 400);
});

test("failed validations never create a submission (no orphans, no success response)", { skip }, async () => {
  const count = async () => Number((await pool.query("SELECT count(*) FROM questionnaire_submissions")).rows[0].count);
  const ref = await registerVendor("University");
  const before_ = await count();
  for (const reference of [undefined, null, "", "   ", "REG-2026-0000", "garbage"]) {
    const r = await submit("university", reference, allYes("UNIVERSITY"));
    assert.ok(r.status >= 400 && r.status < 500, `reference ${JSON.stringify(reference)} gave ${r.status}`);
  }
  assert.equal((await submit("university", ref, { "BAS-001": { response: "YES" } })).status, 422);
  assert.equal(await count(), before_);
});

test("the database itself refuses a final submission without a verified registration", { skip }, async () => {
  const def = async (ind) => (await pool.query("SELECT questionnaire_id FROM questionnaire_definitions WHERE industry=$1 AND status='published' ORDER BY version DESC LIMIT 1", [ind])).rows[0];
  const insert = async (ref, ind, status = "submitted") => {
    const d = await def(ind);
    return pool.query(
      `INSERT INTO questionnaire_submissions (vendor_reference, questionnaire_id, questionnaire_version, submission_status, submitted_at)
       VALUES ($1,$2,1,$3, CASE WHEN $3='submitted' THEN now() END)`, [ref, d.questionnaire_id, status]);
  };
  await assert.rejects(insert(null, "UNIVERSITY"), /needs a registration reference/);
  await assert.rejects(insert("   ", "UNIVERSITY"), /needs a registration reference/);
  await assert.rejects(insert("REG-2026-0000", "UNIVERSITY"), /does not exist/);
  const draft = await registerVendor("University", "draft");
  await assert.rejects(insert(draft, "UNIVERSITY"), /is not pending/);
  const active = await registerVendor("University", "active");
  await assert.rejects(insert(active, "UNIVERSITY"), /is not pending/);
  const bank = await registerVendor("Banking & Financial Services");
  await assert.rejects(insert(bank, "UNIVERSITY"), /does not match/);   // another industry's questionnaire
  await insert(bank, "BANKING_FINANCIAL_SERVICES");                     // the right one is accepted
});

test("an interrupted submission leaves nothing behind", { skip }, async () => {
  const ref = await registerVendor("Healthcare & Pharmaceuticals");
  const d = (await pool.query("SELECT questionnaire_id FROM questionnaire_definitions WHERE industry='HEALTHCARE_PHARMACEUTICALS' AND status='published'")).rows[0];
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query(`INSERT INTO questionnaire_submissions (vendor_reference, questionnaire_id, questionnaire_version, submission_status, submitted_at)
                   VALUES ($1,$2,1,'submitted',now())`, [ref, d.questionnaire_id]);
    await assert.rejects(c.query(`INSERT INTO questionnaire_answers (submission_id, questionnaire_id, question_id, response)
                                  SELECT currval('questionnaire_submissions_submission_id_seq'), $1, 'NOPE-999', 'YES'`, [d.questionnaire_id]));
    await c.query("ROLLBACK");
  } finally { c.release(); }
  assert.equal((await pool.query("SELECT count(*)::int n FROM questionnaire_submissions WHERE vendor_reference=$1", [ref])).rows[0].n, 0);
  assert.equal((await submit("healthcare-pharmaceuticals", ref, allYes("HEALTHCARE_PHARMACEUTICALS"))).status, 201); // can still submit
});

test("historical reference-less rows stay isolated; new answer ids keep increasing", { skip }, async () => {
  const d = (await pool.query("SELECT questionnaire_id FROM questionnaire_definitions WHERE industry='UNIVERSITY' AND status='published'")).rows[0];
  // simulate the legacy row (written by an older server) by bypassing the new guard once
  await pool.query("ALTER TABLE questionnaire_submissions DISABLE TRIGGER qsub_require_registration");
  const old = (await pool.query(`INSERT INTO questionnaire_submissions (vendor_reference, questionnaire_id, questionnaire_version, submission_status, submitted_at)
                                 VALUES (NULL,$1,1,'submitted',now()) RETURNING submission_id`, [d.questionnaire_id])).rows[0];
  await pool.query("ALTER TABLE questionnaire_submissions ENABLE TRIGGER qsub_require_registration");
  await pool.query(`INSERT INTO questionnaire_answers (submission_id, questionnaire_id, question_id, response) VALUES ($1,$2,'BAS-001','YES')`, [old.submission_id, d.questionnaire_id]);
  const maxBefore = Number((await pool.query("SELECT max(answer_id) m FROM questionnaire_answers")).rows[0].m);

  const ref = await registerVendor("University");
  assert.equal((await submit("university", ref, allYes("UNIVERSITY"))).status, 201);
  const ids = (await pool.query("SELECT answer_id FROM vendor_questionnaire_responses WHERE vendor_reference=$1 ORDER BY answer_id", [ref])).rows.map((x) => Number(x.answer_id));
  assert.equal(ids.length, 30);
  assert.ok(ids[0] > maxBefore, "new answer ids continue after every previously seen id");
  assert.deepEqual(ids, ids.map((_, i) => ids[0] + i)); // consecutive
  // the legacy row is still visible as reference-less (not rewritten, not attached to anyone)
  const legacy = (await pool.query("SELECT vendor_reference FROM vendor_questionnaire_responses WHERE submission_id=$1", [old.submission_id])).rows;
  assert.deepEqual(legacy.map((x) => x.vendor_reference), [null]);
});

test("read-only account can read projections but cannot write", { skip }, async () => {
  const subs = await readerPool.query("SELECT * FROM vendor_questionnaire_submissions");
  assert.ok(subs.rowCount >= 1);
  const resp = await readerPool.query("SELECT * FROM vendor_questionnaire_responses WHERE submission_id=$1", [subs.rows[0].submission_id]);
  assert.equal(resp.rowCount, Number(subs.rows[0].answer_count));
  await assert.rejects(readerPool.query("INSERT INTO questionnaire_answers (submission_id, questionnaire_id, question_id, response) VALUES (1,1,'BAS-001','YES')"), /permission denied/);
  await assert.rejects(readerPool.query("UPDATE questionnaire_submissions SET submission_status='draft'"), /permission denied/);
  await assert.rejects(readerPool.query("DELETE FROM questionnaire_answers"), /permission denied/);
  await assert.rejects(readerPool.query("SELECT * FROM questionnaire_answers"), /permission denied/);
});
