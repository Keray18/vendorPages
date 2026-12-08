import express from "express";
import { INDUSTRIES, industryFromLabel, industryFromSlug, slugOf } from "./industries.js";
import { validateAnswers } from "./logic.js";

const REF_RE = /^REG-\d{4}-\d{4,}$/;
const QCOLS = `question_id, origin, category, category_description, question_text, guidance, required,
               criticality, response_type, applicability, display_order`;

// Tiny in-memory per-IP limiter so one client cannot hammer the API.
function rateLimit({ max, windowMs }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const rec = hits.get(req.ip);
    if (!rec || now > rec.reset) hits.set(req.ip, { n: 1, reset: now + windowMs });
    else if (++rec.n > max) return res.status(429).json({ error: "Too many requests. Please slow down." });
    if (hits.size > 5000) for (const [k, v] of hits) if (now > v.reset) hits.delete(k);
    next();
  };
}

/**
 * One public page per industry: /api/q/:industry  (university, banking-financial-services, ...).
 * The vendor types the registration reference it was given. The reference must belong to a submitted
 * registration whose industry matches the page. There are no tokens or keys.
 */
export function questionnaireRouter(pool, cfg) {
  const router = express.Router();
  router.use(rateLimit({ max: 120, windowMs: 60_000 }));

  const wrap = (fn) => (req, res, next) => fn(req, res, next).catch((e) => {
    console.error("questionnaire error:", e.code ?? "", e.message); // never log answers
    res.status(500).json({ error: "Server error. Please try again." });
  });

  // Industry from the URL, then the reference checked against the registration record.
  async function resolve(db, slug, reference) {
    if (typeof reference === "string") reference = reference.trim().toUpperCase();
    const industry = industryFromSlug(slug);
    if (!industry) return { status: 404, body: { error: "UNKNOWN_INDUSTRY", message: "This questionnaire page does not exist." } };
    if (typeof reference !== "string" || !REF_RE.test(reference))
      return { status: 400, body: { error: "Enter your registration reference, for example REG-2026-0001." } };
    const reg = (await db.query(
      `SELECT legal_company_name, industry, status FROM vendor_registration_submissions
       WHERE registration_reference=$1 ORDER BY id DESC LIMIT 1`, [reference])).rows[0];
    if (!reg) return { status: 404, body: { error: "We could not find that registration reference." } };
    if (reg.status === "draft")
      return { status: 409, body: { error: "That registration has not been submitted yet. Please finish registration first." } };
    const regIndustry = industryFromLabel(reg.industry);
    if (!regIndustry)
      return { status: 422, body: { error: "CONFIG_ERROR", message: "Your registration has no recognised industry. Please contact the organisation." } };
    if (regIndustry !== industry)
      return { status: 409, body: { error: `This reference is registered under ${INDUSTRIES[regIndustry].label}. Please use the /${slugOf(regIndustry)} page.` } };
    const def = (await db.query(
      `SELECT questionnaire_id, version, title FROM questionnaire_definitions
       WHERE industry=$1 AND status='published' ORDER BY version DESC LIMIT 1`, [industry])).rows[0];
    if (!def) return { status: 500, body: { error: "CONFIG_ERROR", message: `No published questionnaire for ${industry}. Run the seed script.` } };
    const submitted = (await db.query(
      "SELECT 1 FROM questionnaire_submissions WHERE vendor_reference=$1 AND submission_status='submitted' LIMIT 1", [reference])).rowCount > 0;
    // Only a 'pending' registration can answer. Once answered it reads as submitted whatever IT has set since.
    if (!submitted && reg.status !== "pending")
      return { status: 409, body: { error: "This registration is no longer open for the questionnaire. Please contact the organisation." } };
    return { industry, reg, def, submitted, reference };
  }

  // Load the questionnaire for a vendor (after they typed their reference).
  router.get("/:slug", wrap(async (req, res) => {
    const r = await resolve(pool, req.params.slug, req.query.reference);
    if (r.status) return res.status(r.status).json(r.body);
    const base = {
      organization: cfg.orgName, vendor_name: r.reg.legal_company_name, vendor_reference: r.reference,
      industry: r.industry, industry_label: INDUSTRIES[r.industry].label, title: r.def.title, version: r.def.version,
    };
    if (r.submitted) return res.json({ ...base, state: "submitted", sections: [] });
    const questions = (await pool.query(
      `SELECT ${QCOLS} FROM questionnaire_questions WHERE questionnaire_id=$1 ORDER BY display_order`, [r.def.questionnaire_id])).rows;
    const sections = [];
    for (const q of questions) {
      let s = sections[sections.length - 1];
      if (!s || s.category !== q.category) sections.push((s = { category: q.category, description: q.category_description, questions: [] }));
      s.questions.push({ question_id: q.question_id, text: q.question_text, guidance: q.guidance, required: q.required,
                         criticality: q.criticality, applicability: q.applicability });
    }
    res.json({ ...base, state: "open", sections });
  }));

  // Submit. Inserts an immutable submission with its answers in one transaction.
  // The database trigger qsub_mark_being_assessed (migration 007) moves the registration pending -> being_assessed.
  router.post("/:slug", wrap(async (req, res) => {
    const given = typeof req.body?.reference === "string" ? req.body.reference.trim().toUpperCase() : undefined;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // serialize submits for one vendor so two clicks cannot both succeed
      if (given) await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["q:" + given]);
      const r = await resolve(client, req.params.slug, given);
      if (r.status) { await client.query("ROLLBACK"); return res.status(r.status).json(r.body); }
      if (r.submitted) { await client.query("ROLLBACK"); return res.status(409).json({ error: "already_submitted" }); }

      const questions = (await client.query(
        `SELECT ${QCOLS} FROM questionnaire_questions WHERE questionnaire_id=$1 ORDER BY display_order`, [r.def.questionnaire_id])).rows;
      const { errors, clean } = validateAnswers(questions, req.body?.answers, { final: true });
      if (Object.keys(errors).length) { await client.query("ROLLBACK"); return res.status(422).json({ errors }); }

      const sub = (await client.query(
        `INSERT INTO questionnaire_submissions (vendor_reference, questionnaire_id, questionnaire_version, submission_status, submitted_at)
         VALUES ($1,$2,$3,'submitted', now()) RETURNING submission_id`,
        [r.reference, r.def.questionnaire_id, r.def.version])).rows[0];
      const ids = Object.keys(clean);
      await client.query(
        `INSERT INTO questionnaire_answers (submission_id, questionnaire_id, question_id, response, explanation)
         SELECT $1, $2, q, r, NULLIF(e, '') FROM unnest($3::text[], $4::text[], $5::text[]) AS t(q, r, e)`,
        [sub.submission_id, r.def.questionnaire_id, ids, ids.map((i) => clean[i].response), ids.map((i) => clean[i].explanation)]);
      await client.query("COMMIT");
      res.status(201).json({ ok: true, submission_id: sub.submission_id });
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      if (e.code === "23505") return res.status(409).json({ error: "already_submitted" });
      throw e;
    } finally {
      client.release();
    }
  }));

  return router;
}
