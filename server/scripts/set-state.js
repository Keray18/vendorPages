// DPO actions. usage: npm run set-state -- REG-2026-0001 corrections_requested|verified|rejected
import { pool } from "../db.js";

const [ref, state] = process.argv.slice(2);
if (!["corrections_requested", "verified", "rejected"].includes(state)) {
  console.error("state must be corrections_requested, verified or rejected");
  process.exit(1);
}
const r = await pool.query("UPDATE vendor_invitations SET state=$2 WHERE registration_reference=$1", [ref, state]);
console.log(r.rowCount ? `${ref} -> ${state}` : "no such reference");
await pool.end();
