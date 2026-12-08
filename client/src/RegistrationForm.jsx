import { useEffect, useRef, useState } from "react";

const INDUSTRIES = [
  "University", "Banking & Financial Services", "Healthcare & Pharmaceuticals", "IT & Technology", "E-commerce & Retail",
];
const RELATIONS = ["store", "receive", "access", "process"];
const EMPTY = {
  legal_company_name: "", business_email: "",
  trade_name: "", industry: "", registered_address: "", country: "", contact_person: "", business_phone: "",
  pan: "", gstin: "", cin: "", website: "", services_provided: "", data_relationship: "",
  data_categories: "", processing_locations: "", evidence_references: "",
};

const LABELS = {
  legal_company_name: "Legal company name", business_email: "Business email",
  registered_address: "Registered address", country: "Country", contact_person: "Contact person",
  business_phone: "Business phone", pan: "PAN", gstin: "GSTIN", cin: "CIN", website: "Website",
  services_provided: "Services provided", data_relationship: "Data relationship",
  data_categories: "Data categories", processing_locations: "Processing locations",
  evidence_references: "Evidence references", trade_name: "Trade name", industry: "Industry",
};

async function api(path, body) {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch { /* non-JSON error body */ }
  return { ok: res.ok, status: res.status, data };
}

export default function RegistrationForm() {
  const [reference, setReference] = useState(null); // remembered in this browser so a draft can be resumed
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const summaryRef = useRef(null);

  // Resume a saved draft / show a submitted registration (reference is kept in this browser).
  useEffect(() => {
    (async () => {
      let ref = null;
      try { ref = localStorage.getItem("vendorRef"); } catch { /* storage unavailable */ }
      if (ref) {
        try {
          const res = await fetch("/api/form?r=" + encodeURIComponent(ref));
          if (res.ok) {
            const d = await res.json();
            setReference(d.reference);
            setValues({ ...EMPTY, ...d.values });
            setSubmitted(d.status !== "draft"); // pending, being_assessed, active, suspended, terminated... are all locked
          }
        } catch { /* start with an empty form */ }
      }
      setLoading(false);
    })();
  }, []);

  const set = (name, value) => setValues((v) => ({ ...v, [name]: value }));
  const relations = values.data_relationship.split(",").map((s) => s.trim()).filter(Boolean);
  const toggleRelation = (r) =>
    set("data_relationship", RELATIONS.filter((x) => (x === r ? !relations.includes(r) : relations.includes(x))).join(", "));

  async function send(action) {
    setBusy(true); setErrors({}); setNotice("");
    try {
      const { ok, status, data } = await api("/api/submit", { reference, action, fields: values });
      if (ok) {
        setReference(data.reference);
        try { localStorage.setItem("vendorRef", data.reference); } catch { /* ignore */ }
        if (action === "submit") { setSubmitted(true); window.scrollTo(0, 0); }
        else setNotice("Draft saved. Your registration reference will be issued when you submit.");
      } else if (status === 422) {
        setErrors(data.errors);
        setTimeout(() => summaryRef.current?.focus(), 0);
      } else if (status === 409) {
        setSubmitted(true);
      } else setNotice(data.error ?? "Something went wrong.");
    } catch {
      setNotice("Cannot reach the server.");
    } finally { setBusy(false); }
  }

  if (loading) return <main className="card"><p>Loading…</p></main>;

  const errList = Object.entries(errors);

  const text = (name, { type = "text", placeholder, hint, textarea } = {}) => (
    <div className="field">
      <label htmlFor={name}>{LABELS[name]}</label>
      {textarea ? (
        <textarea id={name} rows={3} maxLength={2000} value={values[name]} aria-invalid={!!errors[name]} disabled={submitted}
          onChange={(e) => set(name, e.target.value)} placeholder={placeholder} />
      ) : (
        <input id={name} type={type} maxLength={2000} value={values[name]} aria-invalid={!!errors[name]} disabled={submitted}
          onChange={(e) => set(name, e.target.value)} placeholder={placeholder} />
      )}
      {hint && !errors[name] && <small>{hint}</small>}
      {errors[name] && <span className="err">{errors[name]}</span>}
    </div>
  );

  return (
    <main className="card">
      <h1>Vendor registration</h1>
      {submitted && (
        <p className="banner">Submitted. Your registration reference is {reference?.startsWith("REG-") ? <strong>{reference}</strong> : "being issued"}. Keep it for the questionnaire. It is awaiting review and can no longer be edited.</p>
      )}
      {errList.length > 0 && (
        <div className="summary" role="alert" tabIndex={-1} ref={summaryRef}>
          <strong>Please fix {errList.length} {errList.length === 1 ? "problem" : "problems"}:</strong>
          <ul>{errList.map(([k, m]) => <li key={k}><a href={`#${k}`}>{LABELS[k]}</a>: {m}</li>)}</ul>
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); send("submit"); }} noValidate>
        {text("legal_company_name")}
        {text("business_email", { type: "email" })}

        {text("trade_name")}
        <div className="field">
          <label htmlFor="industry">{LABELS.industry}</label>
          <select id="industry" value={values.industry} disabled={submitted} aria-invalid={!!errors.industry}
            onChange={(e) => set("industry", e.target.value)}>
            <option value="">Select an industry…</option>
            {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
          {errors.industry && <span className="err">{errors.industry}</span>}
        </div>
        {text("registered_address", { textarea: true })}
        {text("country", { placeholder: "e.g. India" })}
        {text("contact_person")}
        {text("business_phone", { type: "tel", placeholder: "+91 98765 43210" })}

        <fieldset>
          <legend>Identifiers</legend>
          <p className="hint">Indian vendors: provide at least one of PAN, GSTIN or CIN. Non-Indian vendors: leave these blank.</p>
          {text("pan", { placeholder: "AABCU9603R" })}
          {text("gstin", { placeholder: "07AABCU9603R1ZX" })}
          {text("cin", { placeholder: "U72900DL2010PTC123456" })}
        </fieldset>

        {text("website", { type: "url", placeholder: "https://example.com" })}
        {text("services_provided", { textarea: true })}

        <fieldset id="data_relationship" aria-invalid={!!errors.data_relationship}>
          <legend>Data relationship</legend>
          <div className="checks">
            {RELATIONS.map((r) => (
              <label key={r} className="check">
                <input type="checkbox" checked={relations.includes(r)} disabled={submitted} onChange={() => toggleRelation(r)} /> {r}
              </label>
            ))}
          </div>
          {errors.data_relationship && <span className="err">{errors.data_relationship}</span>}
        </fieldset>

        {text("data_categories", { textarea: true, hint: "Recommended: the kinds of data you handle." })}
        {text("processing_locations", { hint: "Recommended: where data is processed or stored." })}
        {text("evidence_references", { textarea: true })}

        {notice && <p className="notice" role="status">{notice}</p>}
        {!submitted && (
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => send("draft")}>Save draft</button>
            <button type="submit" disabled={busy}>{busy ? "Working…" : "Submit"}</button>
          </div>
        )}
      </form>
    </main>
  );
}
