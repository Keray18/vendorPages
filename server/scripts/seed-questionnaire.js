import { pool } from "../db.js";
import { seedQuestionnaires } from "../questionnaire/seed.js";

const created = await seedQuestionnaires(pool);
console.log(created.length ? `published v1 for: ${created.join(", ")}` : "nothing to do (already seeded)");
await pool.end();
