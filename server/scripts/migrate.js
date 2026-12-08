// Applies every migrations/*.sql file in name order. Each migration is re-runnable,
// so this is safe on a fresh database and on one that is already up to date.
import { readFileSync, readdirSync } from "fs";
import { pool } from "../db.js";

const dir = new URL("../migrations/", import.meta.url);
for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
  await pool.query(readFileSync(new URL(file, dir), "utf8"));
  console.log("applied", file);
}
await pool.end();
