import { useEffect, useMemo, useRef, useState } from "react";
import "./questionnaire.css";

const OPTIONS = [
  { value: "YES", label: "Yes" },
  { value: "PARTIAL", label: "Partially" },
  { value: "NO", label: "No" },
  { value: "NA", label: "Not applicable" },
];
const CRIT = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", CRITICAL: "Critical" };

// Same rules as the server (the server is the authority).
function applicable(q, answers) {
  const r = q.applicability;
  if (!r) return true;
  const given = answers[r.question_id]?.response;
  if (Array.isArray(r.in)) return r.in.includes(given);
  if (Array.isArray(r.not_in)) return !r.not_in.includes(given);
  return true;
}
function problem(q, a) {
  if (!a?.response) return "Answer required";
  const text = (a.explanation ?? "").trim();
  if (a.response === "NA" && text.length < 3) return "Please say why this is not applicable";
  if (q.criticality === "CRITICAL" && (a.response === "NO" || a.response === "PARTIAL") && text.length < 10)
    return "Please explain, this is a critical control";
  return null;
}

async function call(path, body) {
  const res = await fetch("/api/q" + path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  return { ok: res.ok, status: res.status, data };
}

function Ring({ pct }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 64 64" role="img" aria-label={`${pct}% complete`}>
      <circle cx="32" cy="32" r={r} className="ring-bg" />
      <circle cx="32" cy="32" r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform="rotate(-90 32 32)" />
      <text x="32" y="37" textAnchor="middle" className="ring-txt">{pct}%</text>
    </svg>
  );
}

// slug: the URL path (e.g. "university"). label: the industry name shown before the vendor is identified.
export default function Questionnaire({ slug, label }) {
  const [data, setData] = useState(null);
  const [fatal, setFatal] = useState("");
  const [refInput, setRefInput] = useState("");
  const [startError, setStartError] = useState("");
  const [reference, setReference] = useState("");
  const [answers, setAnswers] = useState({});
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const [done, setDone] = useState(false);
  const headingRef = useRef(null);

  async function load(ref) {
    setStartError(""); setBusy(true);
    try {
      const { ok, data: d } = await call(`/${slug}?reference=${encodeURIComponent(ref)}`);
      if (ok) { setData(d); setReference(ref); setDone(d.state === "submitted"); }
      else if (d.error === "UNKNOWN_INDUSTRY") setFatal(d.message);
      else setStartError(d.message ?? d.error ?? "Could not load the questionnaire.");
    } catch { setStartError("Cannot reach the server. Please try again."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    const warn = (e) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const sections = useMemo(() => {
    if (!data) return [];
    return data.sections.map((s) => ({ ...s, visible: s.questions.filter((q) => applicable(q, answers)) }));
  }, [data, answers]);

  const stats = useMemo(() => {
    let total = 0, answered = 0;
    const issues = [];
    sections.forEach((s, si) => s.visible.forEach((q) => {
      total++;
      const p = problem(q, answers[q.question_id]);
      if (!p) answered++; else issues.push({ si, q, p });
    }));
    return { total, answered, issues, pct: total ? Math.round((answered / total) * 100) : 0 };
  }, [sections, answers]);

  useEffect(() => { headingRef.current?.focus(); window.scrollTo({ top: 0 }); }, [step]);

  if (fatal) return (
    <div className="q-app"><div className="q-center card"><h1>Vendor questionnaire</h1><p className="q-error">{fatal}</p></div></div>
  );
  if (!data) return (
    <div className="q-app" data-industry={slug.replace(/-/g, "_")}>
      <div className="q-center card q-start">
        <p className="q-kicker">{label}</p>
        <h1>Vendor due diligence questionnaire</h1>
        <p className="q-desc">Enter the registration reference from your email, for example REG-2026-0001.</p>
        <form onSubmit={(e) => { e.preventDefault(); load(refInput.trim().toUpperCase()); }}>
          <label htmlFor="ref">Registration reference</label>
          <input id="ref" value={refInput} onChange={(e) => setRefInput(e.target.value)} placeholder="REG-2026-0001"
            autoFocus autoComplete="off" aria-invalid={!!startError} />
          {startError && <p className="q-error" role="alert">{startError}</p>}
          <button type="submit" disabled={busy || !refInput.trim()}>{busy ? "Checking…" : "Start"}</button>
        </form>
      </div>
    </div>
  );

  const accent = data.industry.toLowerCase();
  const header = (
    <header className="q-head">
      <div>
        <div className="q-org">{data.organization}</div>
        <h1>{data.title}</h1>
        <div className="q-meta">
          <span>{data.vendor_name}</span><span className="dot" /><span>{data.vendor_reference}</span><span className="dot" /><span className="q-badge">{data.industry_label}</span>
        </div>
      </div>
      <Ring pct={done ? 100 : stats.pct} />
    </header>
  );

  if (done) return (
    <div className="q-app" data-industry={accent}>{header}
      <main className="q-main"><div className="card q-thanks">
        <div className="tick" aria-hidden="true" />
        <h2 ref={headingRef} tabIndex={-1}>Questionnaire submitted</h2>
        <p>Thank you. Your answers have been sent to {data.organization} for review. You cannot edit them now.</p>
        <p className="q-note">Answers are self-reported and will be reviewed by {data.organization}.</p>
      </div></main>
    </div>
  );

  const isReview = step === sections.length;
  const section = sections[step];

  const setAnswer = (id, patch) => {
    setAnswers((a) => ({ ...a, [id]: { response: "", explanation: "", ...a[id], ...patch } }));
    setDirty(true); setNotice("");
    setErrors((e) => { if (!e[id]) return e; const { [id]: _drop, ...rest } = e; return rest; });
  };

  const payload = () => Object.fromEntries(Object.entries(answers).filter(([, a]) => a.response));

  async function submit() {
    setBusy(true); setNotice("");
    try {
      const { ok, status, data: d } = await call("/" + slug, { reference, answers: payload() });
      if (ok) { setDirty(false); setDone(true); }
      else if (status === 422) {
        setErrors(d.errors ?? {}); setNotice("Some answers need attention.");
        const first = stats.issues[0]; if (first) setStep(first.si);
      } else if (status === 409 && d.error === "already_submitted") setDone(true);
      else setNotice(d.message ?? d.error ?? "Something went wrong.");
    } catch { setNotice("Cannot reach the server."); }
    finally { setBusy(false); }
  }

  const sectionDone = (s) => s.visible.every((q) => !problem(q, answers[q.question_id]));
  let number = 0;
  sections.slice(0, step).forEach((s) => { number += s.visible.length; });

  return (
    <div className="q-app" data-industry={accent}>
      {header}
      <div className="q-bar" role="progressbar" aria-valuemin={0} aria-valuemax={stats.total} aria-valuenow={stats.answered}
        aria-label="Questions completed"><span style={{ width: stats.pct + "%" }} /></div>
      <p className="q-count">{stats.answered} of {stats.total} questions completed</p>

      <div className="q-layout">
        <nav className="q-nav" aria-label="Sections">
          {sections.map((s, i) => (
            <button key={s.category} type="button" className={`q-step ${i === step ? "on" : ""} ${sectionDone(s) ? "ok" : ""}`}
              aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>
              <span className="q-step-dot" aria-hidden="true">{sectionDone(s) ? "" : i + 1}</span>
              <span className="q-step-txt">{s.category}</span>
            </button>
          ))}
          <button type="button" className={`q-step ${isReview ? "on" : ""}`} onClick={() => setStep(sections.length)}>
            <span className="q-step-dot review" aria-hidden="true" /><span className="q-step-txt">Review and submit</span>
          </button>
        </nav>

        <main className="q-main">
          {!isReview ? (
            <section className="card" aria-labelledby="sec-title">
              <p className="q-kicker">Section {step + 1} of {sections.length}</p>
              <h2 id="sec-title" ref={headingRef} tabIndex={-1}>{section.category}</h2>
              <p className="q-desc">{section.description}</p>
              {section.visible.map((q, i) => {
                const a = answers[q.question_id] ?? {};
                const need = a.response === "NA" ? "Why is this not applicable?"
                  : q.criticality === "CRITICAL" && (a.response === "NO" || a.response === "PARTIAL") ? "Please explain (required for critical controls)" : null;
                const open = need || a.explanation;
                return (
                  <fieldset key={q.question_id} className={`q-card ${errors[q.question_id] ? "bad" : ""}`}>
                    <legend>
                      <span className="q-num">{number + i + 1}</span>
                      <span className="q-text">{q.text}</span>
                    </legend>
                    <div className="q-tags">
                      <span className={`tag c-${q.criticality.toLowerCase()}`}>{CRIT[q.criticality]} priority</span>
                      <span className="q-id">{q.question_id}</span>
                    </div>
                    <div className="q-opts" role="radiogroup" aria-label={q.text}>
                      {OPTIONS.map((o) => (
                        <label key={o.value} className={`opt o-${o.value.toLowerCase()} ${a.response === o.value ? "sel" : ""}`}>
                          <input type="radio" name={q.question_id} value={o.value} checked={a.response === o.value}
                            onChange={() => setAnswer(q.question_id, { response: o.value })} />
                          <span>{o.label}</span>
                        </label>
                      ))}
                    </div>
                    {open ? (
                      <label className="q-expl">
                        <span>{need ?? "Comment (optional)"}</span>
                        <textarea rows={2} maxLength={2000} value={a.explanation ?? ""} aria-invalid={!!errors[q.question_id]}
                          onChange={(e) => setAnswer(q.question_id, { explanation: e.target.value })} />
                      </label>
                    ) : a.response ? (
                      <button type="button" className="link" onClick={() => setAnswer(q.question_id, { explanation: " " })}>Add a comment</button>
                    ) : null}
                    {errors[q.question_id] && <p className="q-error" role="alert">{errors[q.question_id]}</p>}
                  </fieldset>
                );
              })}
            </section>
          ) : (
            <section className="card" aria-labelledby="rev-title">
              <p className="q-kicker">Almost done</p>
              <h2 id="rev-title" ref={headingRef} tabIndex={-1}>Review and submit</h2>
              <ul className="q-sum">
                {sections.map((s, i) => {
                  const ok = s.visible.filter((q) => !problem(q, answers[q.question_id])).length;
                  return (
                    <li key={s.category}>
                      <button type="button" className="link" onClick={() => setStep(i)}>{s.category}</button>
                      <span className={ok === s.visible.length ? "good" : "warn"}>{ok}/{s.visible.length}</span>
                    </li>
                  );
                })}
              </ul>
              {stats.issues.length > 0 ? (
                <div className="q-issues" role="status">
                  <strong>{stats.issues.length} {stats.issues.length === 1 ? "item needs" : "items need"} attention before you can submit:</strong>
                  <ul>
                    {stats.issues.slice(0, 8).map(({ si, q, p }) => (
                      <li key={q.question_id}><button type="button" className="link" onClick={() => setStep(si)}>{q.question_id}</button>: {p}</li>
                    ))}
                    {stats.issues.length > 8 && <li>and {stats.issues.length - 8} more</li>}
                  </ul>
                </div>
              ) : <p className="q-ok">Everything is answered. Submitting is final, you will not be able to edit afterwards.</p>}
              <p className="q-note">Answers are self-reported. {data.organization} will review them.</p>
            </section>
          )}

          <footer className="q-foot">
            <div className="q-foot-msg" role="status">{notice}</div>
            <button type="button" className="ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Previous</button>
            {!isReview
              ? <button type="button" onClick={() => setStep(step + 1)}>{step === sections.length - 1 ? "Review answers" : "Next"}</button>
              : <button type="button" disabled={busy || stats.issues.length > 0} onClick={submit}>{busy ? "Submitting…" : "Submit questionnaire"}</button>}
          </footer>
        </main>
      </div>
    </div>
  );
}
