import { test } from "node:test";
import assert from "node:assert/strict";
import { INDUSTRY_IDS, industryFromLabel, industryFromSlug, slugOf } from "./industries.js";
import { buildQuestions, BASELINE_SECTIONS } from "./catalogue.js";
import { validateAnswers, isApplicable } from "./logic.js";

const baselineIds = BASELINE_SECTIONS.flatMap((s) => s.questions.map((q) => q[0]));
const PREFIX = { UNIVERSITY: "UNI", BANKING_FINANCIAL_SERVICES: "BFS", HEALTHCARE_PHARMACEUTICALS: "HCP", IT_TECHNOLOGY: "ITT", ECOMMERCE_RETAIL: "ECR" };

test("baseline has 22 questions BAS-001..BAS-022", () => {
  assert.deepEqual(baselineIds, Array.from({ length: 22 }, (_, i) => `BAS-${String(i + 1).padStart(3, "0")}`));
});

for (const industry of INDUSTRY_IDS) {
  test(`${industry} gets baseline + its own 8 questions only`, () => {
    const qs = buildQuestions(industry);
    const ids = qs.map((q) => q.question_id);
    assert.equal(qs.length, 30);
    assert.equal(new Set(ids).size, 30, "ids unique");
    assert.deepEqual(ids.slice(0, 22), baselineIds);
    assert.ok(ids.slice(22).every((id) => id.startsWith(PREFIX[industry] + "-")));
    const orders = qs.map((q) => q.display_order);
    assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
  });
}

test("URL slugs: one per industry, round trip, unknown rejected", () => {
  assert.deepEqual(INDUSTRY_IDS.map(slugOf),
    ["university", "banking-financial-services", "healthcare-pharmaceuticals", "it-technology", "ecommerce-retail"]);
  for (const id of INDUSTRY_IDS) assert.equal(industryFromSlug(slugOf(id)), id);
  assert.equal(industryFromSlug("mining"), undefined);
  assert.equal(industryFromSlug("IT_TECHNOLOGY"), undefined);
});

test("registration labels map to identifiers; unknown or missing do not", () => {
  assert.equal(industryFromLabel("IT & Technology"), "IT_TECHNOLOGY");
  assert.equal(industryFromLabel("University"), "UNIVERSITY");
  assert.equal(industryFromLabel("Mining"), undefined);
  assert.equal(industryFromLabel(null), undefined);
  assert.equal(industryFromLabel(""), undefined);
});

const qs = buildQuestions("UNIVERSITY");
const allYes = () => Object.fromEntries(qs.map((q) => [q.question_id, { response: "YES" }]));

test("complete valid submission passes", () => assert.deepEqual(validateAnswers(qs, allYes(), { final: true }).errors, {}));

test("mandatory question missing is rejected on submit, allowed in draft", () => {
  const a = allYes(); delete a["BAS-001"];
  assert.equal(validateAnswers(qs, a, { final: true }).errors["BAS-001"], "Answer required");
  assert.deepEqual(validateAnswers(qs, a, { final: false }).errors, {});
});

test("invalid response rejected", () => {
  const a = allYes(); a["BAS-002"] = { response: "MAYBE" };
  assert.equal(validateAnswers(qs, a, { final: false }).errors["BAS-002"], "Invalid answer");
});

test("Not Applicable needs a reason on submit; valid reason accepted", () => {
  const a = allYes(); a["UNI-001"] = { response: "NA" };
  assert.ok(validateAnswers(qs, a, { final: true }).errors["UNI-001"]);
  a["UNI-001"] = { response: "NA", explanation: "We hold no student records" };
  const r = validateAnswers(qs, a, { final: true });
  assert.deepEqual(r.errors, {});
  assert.equal(r.clean["UNI-001"].explanation, "We hold no student records");
});

test("critical No/Partially needs justification", () => {
  const a = allYes(); a["BAS-008"] = { response: "NO" };
  assert.ok(validateAnswers(qs, a, { final: true }).errors["BAS-008"]);
  a["BAS-008"] = { response: "PARTIAL", explanation: "MFA on VPN only, rolling out to admins" };
  assert.deepEqual(validateAnswers(qs, a, { final: true }).errors, {});
  a["BAS-002"] = { response: "NO" }; // non-critical: no justification needed
  assert.deepEqual(validateAnswers(qs, a, { final: true }).errors, {});
});

test("questions from another industry are rejected", () => {
  const a = allYes(); a["BFS-001"] = { response: "YES" };
  assert.ok(validateAnswers(qs, a, { final: true }).errors._);
});

test("conditional questions: NA on BAS-011 makes BAS-012 not applicable", () => {
  const a = allYes(); a["BAS-011"] = { response: "NA", explanation: "No data stored by us" }; delete a["BAS-012"];
  assert.equal(isApplicable(qs.find((q) => q.question_id === "BAS-012"), a), false);
  assert.deepEqual(validateAnswers(qs, a, { final: true }).errors, {});
  a["BAS-012"] = { response: "YES" }; // ignored, not stored
  assert.equal(validateAnswers(qs, a, { final: true }).clean["BAS-012"], undefined);
});

test("explanation length and type are bounded", () => {
  const a = allYes(); a["BAS-003"] = { response: "YES", explanation: "x".repeat(2001) };
  assert.ok(validateAnswers(qs, a, { final: false }).errors["BAS-003"]);
  a["BAS-003"] = { response: "YES", explanation: 42 };
  assert.ok(validateAnswers(qs, a, { final: false }).errors["BAS-003"]);
});

test("non-object answers rejected", () => {
  assert.ok(validateAnswers(qs, [], { final: true }).errors._);
  assert.ok(validateAnswers(qs, null, { final: true }).errors._);
});
