import { test } from "node:test";
import assert from "node:assert/strict";
import { normalize, validate } from "./validate.js";

const base = {
  industry: "IT & Technology",
  registered_address: "1 Main Road, Delhi", country: "India", contact_person: "Ravi",
  business_phone: "+91 98765 43210", services_provided: "Cloud hosting",
  data_relationship: ["store", "process"], pan: "AABCU9603R", gstin: "07AABCU9603R1ZX",
};
const run = (o, final = true, invite = {}) => validate(normalize({ ...base, ...o }), { final, invite });

test("valid Indian vendor passes", () => assert.deepEqual(run({}), {}));
test("PAN 4th letter", () => assert.ok(run({ pan: "AABXU9603R", gstin: "" }).pan));
test("GSTIN must embed PAN", () => assert.ok(run({ gstin: "07ZZZZZ9999Z1ZX" }).gstin));
test("Indian needs an identifier", () => assert.ok(run({ pan: "", gstin: "" }).pan));
test("DPO id exempts identifiers", () => assert.deepEqual(run({ pan: "", gstin: "" }, true, { dpo_registration_id: "X1" }), {}));
test("non-Indian must not give PAN", () => assert.ok(run({ country: "Germany" }).pan));
test("non-Indian without ids ok", () => assert.deepEqual(run({ country: "Germany", pan: "", gstin: "" }), {}));
test("Bharat counts as India", () => assert.ok(run({ country: "Bharat", pan: "", gstin: "" }).pan));
test("phone rules", () => {
  assert.ok(run({ business_phone: "12ab567" }).business_phone);
  assert.ok(run({ business_phone: "123" }).business_phone);
});
test("website scheme", () => assert.ok(run({ website: "acme.com" }).website));
test("relationship required on submit only", () => {
  assert.ok(run({ data_relationship: [] }).data_relationship);
  assert.equal(run({ data_relationship: [] }, false).data_relationship, undefined);
});
test("draft allows empty", () => assert.deepEqual(validate(normalize({}), { final: false, invite: {} }), {}));
test("2000 char cap", () => assert.ok(run({ evidence_references: "x".repeat(2001) }).evidence_references));
test("industry required and must be listed", () => {
  assert.ok(run({ industry: "" }).industry);
  assert.ok(run({ industry: "Mining" }).industry);
  assert.equal(run({ industry: "University" }).industry, undefined);
});
