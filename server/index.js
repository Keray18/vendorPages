import express from "express";
import { randomUUID } from "node:crypto";
import { pool } from "./db.js";
import { questionnaireRouter } from "./questionnaire/routes.js";
import { FIELDS, normalize, validate, validEmail, validName } from "./validate.js";

const app = express();
app.use(express.json({ limit: "200kb" }));
app.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

// CORS: the deployed frontend (and any extra origins in CORS_ORIGINS, comma-separated) may call the API.
const ALLOWED_ORIGINS = new Set([
  "https://client-livid-iota-80.vercel.app",
  "http://localhost:5173",
  ...(process.env.CORS_ORIGINS ?? "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    });
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const wrap = (fn) => (req, res) => fn(req, res).catch((e) => {
  console.error(e);
  res.status(500).json({ error: "Server error. Please try again." });
});

const REF_RE = /^REG-\d{4}-\d{4,}$/;
const KEY_RE = /^(REG-\d{4}-\d{4,}|DRAFT-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const ALL = ["legal_company_name", "business_email", "status", ...FIELDS];

// Latest saved row for a reference (or undefined).
async function latest(db, ref) {
  const { rows } = await db.query(
    `SELECT ${ALL.join(", ")} FROM vendor_registration_submissions
     WHERE registration_reference=$1 ORDER BY id DESC LIMIT 1`, [ref]);
  return rows[0];
}

// Reload a saved registration (the browser remembers its reference).
app.get("/api/form", wrap(async (req, res) => {
  const row = KEY_RE.test(req.query.r ?? "") ? await latest(pool, req.query.r) : null;
  if (!row) return res.status(404).json({ error: "Not found" });
  const { status, ...values } = row;
  res.json({ reference: req.query.r, status: status, values: Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v ?? ""])) });
}));

// Save draft or submit. Always INSERTs a new row, never updates one.
app.post("/api/submit", wrap(async (req, res) => {
  const body = req.body ?? {};
  const final = body.action === "submit";
  if (!final && body.action !== "draft") return res.status(400).json({ error: "Bad action" });

  const name = typeof body.fields?.legal_company_name === "string" ? body.fields.legal_company_name.trim() : "";
  const email = typeof body.fields?.business_email === "string" ? body.fields.business_email.trim() : "";
  const values = normalize(body.fields);
  const errors = validate(values, { final, invite: {} });
  if (!validName(name)) errors.legal_company_name = "Must be 2-200 characters";
  if (!validEmail(email)) errors.business_email = "Enter a valid email address (max 254 characters)";
  if (Object.keys(errors).length) return res.status(422).json({ errors });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // `key` identifies the vendor's saved row(s): a private DRAFT- key while unsubmitted, or the REG- reference.
    let key = body.reference;
    if (key) {
      if (!KEY_RE.test(key)) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Unknown registration" }); }
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]); // serialize saves per registration
      const prev = await latest(client, key);
      if (!prev) { await client.query("ROLLBACK"); return res.status(404).json({ error: "Unknown registration" }); }
      // Only a draft can be saved again. Once submitted the row is pending, then being_assessed (questionnaire sent),
      // then IT moves it to active, suspended, termination_in_progress or terminated; none of those may be edited.
      if (prev.status !== "draft") {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "This registration has already been submitted." });
      }
    } else {
      key = "DRAFT-" + randomUUID();
    }
    // Take this row's id first. The reference is made from it (REG-2026-0005 for id 5),
    // so it is unique for the same reason the id is.
    const id = (await client.query(
      "SELECT nextval(pg_get_serial_sequence('vendor_registration_submissions', 'id')) AS id")).rows[0].id;
    // The registration reference is created only when the form is submitted.
    let ref = key;
    if (final && !REF_RE.test(key)) {
      ref = `REG-${new Date().getFullYear()}-${String(id).padStart(4, "0")}`;
    }
    // submission_time uses the column default now()
    const cols = ["id", "registration_reference", "legal_company_name", "business_email", "status", ...FIELDS];
    const vals = [id, ref, name, email, final ? "pending" : "draft", ...FIELDS.map((f) => values[f] || null)];
    await client.query(
      `INSERT INTO vendor_registration_submissions (${cols.join(",")})
       VALUES (${cols.map((_, i) => "$" + (i + 1)).join(",")})`, vals);
    await client.query("COMMIT");
    res.status(201).json({ reference: ref, status: final ? "pending" : "draft" });
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}));

// Vendor due diligence questionnaire (separate feature, own tables). One page per industry.
app.use("/api/q", questionnaireRouter(pool, { orgName: process.env.ORG_NAME ?? "Your organisation" }));

app.listen(process.env.PORT ?? 5000, () => console.log("API listening"));
