// Pure validation rules for questionnaire answers. Used by the API and by the tests.
export const RESPONSES = ["YES", "NO", "PARTIAL", "NA"];
export const MAX_EXPLANATION = 2000;
const MIN_NA_REASON = 3;
const MIN_JUSTIFICATION = 10;

// applicability: null (always) | { question_id, in?: [...], not_in?: [...] } evaluated against earlier answers.
export function isApplicable(question, answers) {
  const rule = question.applicability;
  if (!rule) return true;
  const given = answers[rule.question_id]?.response;
  if (Array.isArray(rule.in)) return rule.in.includes(given);
  if (Array.isArray(rule.not_in)) return !rule.not_in.includes(given);
  return true;
}

// Does this answer need an explanation?
export function explanationNeeded(question, response) {
  if (response === "NA") return { min: MIN_NA_REASON, msg: "Please say why this is not applicable" };
  if (question.criticality === "CRITICAL" && (response === "NO" || response === "PARTIAL"))
    return { min: MIN_JUSTIFICATION, msg: "Please explain, this is a critical control" };
  return null;
}

// questions: rows ordered by display_order. answers: { QID: { response, explanation } }.
// final=false (draft) checks only what was entered; final=true also enforces required questions.
// Returns { errors, clean } where clean holds only valid answers to applicable questions.
export function validateAnswers(questions, answers, { final }) {
  const errors = {};
  const clean = {};
  if (answers === null || typeof answers !== "object" || Array.isArray(answers)) {
    return { errors: { _: "Answers must be an object" }, clean };
  }
  const known = new Map(questions.map((q) => [q.question_id, q]));
  const unknown = Object.keys(answers).filter((id) => !known.has(id));
  if (unknown.length) errors._ = "Unknown question IDs were submitted";

  for (const q of questions) {
    if (!isApplicable(q, answers)) continue; // answers to non-applicable questions are ignored
    const a = answers[q.question_id];
    const response = a && typeof a === "object" ? a.response : undefined;
    if (response === undefined || response === null || response === "") {
      if (final && q.required) errors[q.question_id] = "Answer required";
      continue;
    }
    if (!RESPONSES.includes(response)) { errors[q.question_id] = "Invalid answer"; continue; }
    const raw = a.explanation;
    if (raw !== undefined && raw !== null && typeof raw !== "string") { errors[q.question_id] = "Invalid explanation"; continue; }
    const explanation = (raw ?? "").trim();
    if (explanation.length > MAX_EXPLANATION) { errors[q.question_id] = `Explanation must be at most ${MAX_EXPLANATION} characters`; continue; }
    const need = explanationNeeded(q, response);
    if (final && need && explanation.length < need.min) { errors[q.question_id] = need.msg; continue; }
    clean[q.question_id] = { response, explanation };
  }
  return { errors, clean };
}
