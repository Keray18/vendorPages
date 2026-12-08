// Loads the catalogue into the database: one published questionnaire (version 1) per industry.
// Idempotent. Run after migrations/002_questionnaire.sql:  npm run seed:questionnaire
import { INDUSTRY_IDS } from "./industries.js";
import { CATALOGUE_VERSION, buildQuestions, titleOf } from "./catalogue.js";

export async function seedQuestionnaires(pool) {
  const created = [];
  for (const industry of INDUSTRY_IDS) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const exists = await client.query(
        "SELECT 1 FROM questionnaire_definitions WHERE industry=$1 AND version=$2", [industry, CATALOGUE_VERSION]);
      if (exists.rowCount) { await client.query("ROLLBACK"); continue; }
      const { rows } = await client.query(
        "INSERT INTO questionnaire_definitions (industry, version, title) VALUES ($1,$2,$3) RETURNING questionnaire_id",
        [industry, CATALOGUE_VERSION, titleOf(industry)]);
      const id = rows[0].questionnaire_id;
      for (const q of buildQuestions(industry)) {
        await client.query(
          `INSERT INTO questionnaire_questions
             (questionnaire_id, question_id, origin, category, category_description, question_text, guidance,
              required, criticality, applicability, scoring_metadata, display_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [id, q.question_id, q.origin, q.category, q.category_description, q.question_text, q.guidance,
           q.required, q.criticality, q.applicability, q.scoring_metadata, q.display_order]);
      }
      await client.query("UPDATE questionnaire_definitions SET status='published', published_at=now() WHERE questionnaire_id=$1", [id]);
      await client.query("COMMIT");
      created.push(industry);
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  return created;
}
