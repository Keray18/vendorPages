// usage: npm run invite -- REG-2026-0001 "Acme Pvt Ltd" contact@acme.com [dpoRegistrationId]
import { randomBytes, createHash } from "crypto";
import { pool } from "../db.js";

const [ref, name, email, dpoId] = process.argv.slice(2);
if (!/^REG-\d{4}-\d{4}$/.test(ref ?? "") || !name || !email) {
  console.error('usage: npm run invite -- REG-2026-0001 "Company" email [dpoRegistrationId]');
  process.exit(1);
}
const key = randomBytes(32).toString("base64url");
await pool.query(
  `INSERT INTO vendor_invitations (registration_reference, key_sha256, invited_email, invited_name, dpo_registration_id)
   VALUES ($1,$2,$3,$4,$5)`,
  [ref, createHash("sha256").update(key).digest("hex"), email, name, dpoId || null]
);
console.log(`${process.env.FORM_BASE_URL ?? "http://localhost:5173"}/?r=${ref}&k=${key}`);
await pool.end();
