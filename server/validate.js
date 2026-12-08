export const MAX_CELL = 2000;
export const INDUSTRIES = [
  "University", "Banking & Financial Services", "Healthcare & Pharmaceuticals", "IT & Technology", "E-commerce & Retail",
];
export const RELATIONS = ["store", "receive", "access", "process"];
export const FIELDS = [
  "trade_name", "industry", "registered_address", "country", "contact_person", "business_phone",
  "pan", "gstin", "cin", "website", "services_provided", "data_relationship",
  "data_categories", "processing_locations", "evidence_references",
];

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const CIN_RE = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/;

export const isIndia = (c) => ["india", "in", "bharat"].includes((c ?? "").trim().toLowerCase());

export function normalize(input = {}) {
  const out = {};
  for (const f of FIELDS) {
    let v = input[f];
    if (Array.isArray(v)) v = v.join(", ");
    out[f] = typeof v === "string" ? v.trim() : "";
  }
  for (const f of ["pan", "gstin", "cin"]) out[f] = out[f].toUpperCase();
  return out;
}

// final=false (draft): only format-check what was entered. final=true: enforce required fields.
export function validate(v, { final, invite }) {
  const e = {};
  const has = (k) => v[k] !== "";
  const need = (k, msg) => { if (final && !has(k)) e[k] = msg; };

  for (const k of FIELDS) if (v[k].length > MAX_CELL) e[k] = `Must be at most ${MAX_CELL} characters`;

  need("industry", "Select an industry");
  if (has("industry") && !INDUSTRIES.includes(v.industry)) e.industry = "Select one of the listed industries";

  need("registered_address", "Registered address is required");
  if (has("registered_address") && v.registered_address.length < 5) e.registered_address = "At least 5 characters";

  need("country", "Country is required");

  need("contact_person", "Contact person is required");
  if (has("contact_person") && v.contact_person.length < 2) e.contact_person = "At least 2 characters";

  need("business_phone", "Business phone is required");
  if (has("business_phone")) {
    const digits = v.business_phone.replace(/\D/g, "").length;
    if (!/^[0-9\s+\-()]+$/.test(v.business_phone)) e.business_phone = "Only digits, spaces and + - ( ) are allowed";
    else if (digits < 7 || digits > 15) e.business_phone = "Must contain 7-15 digits";
  }

  if (has("pan")) {
    if (!PAN_RE.test(v.pan)) e.pan = "Format must be AAAAA9999A";
    else if (!"ABCFGHLJPT".includes(v.pan[3])) e.pan = "4th letter must be one of A B C F G H L J P T";
  }
  if (has("gstin")) {
    if (!GSTIN_RE.test(v.gstin)) e.gstin = "15 characters, e.g. 07AABCU9603R1ZX";
    else if (has("pan") && !e.pan && v.gstin.slice(2, 12) !== v.pan) e.gstin = "Characters 3-12 must equal the PAN";
  }
  if (has("cin") && !CIN_RE.test(v.cin)) e.cin = "21 characters, e.g. U72900DL2010PTC123456";

  if (has("country")) {
    const anyId = has("pan") || has("gstin") || has("cin");
    if (isIndia(v.country)) {
      if (final && !anyId && !invite.dpo_registration_id)
        e.pan = "Indian vendors must provide at least one of PAN, GSTIN or CIN";
    } else if (anyId) {
      for (const k of ["pan", "gstin", "cin"]) if (has(k)) e[k] = "PAN, GSTIN and CIN apply to Indian entities only";
    }
  }

  if (has("website") && !/^https?:\/\/\S+$/i.test(v.website)) e.website = "Must start with http:// or https://";

  need("services_provided", "Services provided is required");
  if (has("services_provided") && v.services_provided.length < 5) e.services_provided = "At least 5 characters";

  const rels = v.data_relationship.split(",").map((s) => s.trim()).filter(Boolean);
  if (final && rels.length === 0) e.data_relationship = "Select at least one";
  else if (rels.some((r) => !RELATIONS.includes(r))) e.data_relationship = "Invalid selection";

  if (has("data_categories") && v.data_categories.length < 5) e.data_categories = "At least 5 characters";
  if (has("processing_locations") && v.processing_locations.length < 3) e.processing_locations = "At least 3 characters";

  return e;
}

// Defensive checks for the locked fields (they come from the invitation, not the vendor).
export function validEmail(s) {
  return typeof s === "string" && s.length <= 254 && !/\s/.test(s) && s.split("@").length === 2
    && s.includes(".") && !s.startsWith("@") && !s.endsWith("@");
}
export const validName = (s) => typeof s === "string" && s.trim().length >= 2 && s.trim().length <= 200;
