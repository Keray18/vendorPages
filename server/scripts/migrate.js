import { readFileSync } from "fs";
import { pool } from "../db.js";
await pool.query(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
console.log("schema applied");
await pool.end();
