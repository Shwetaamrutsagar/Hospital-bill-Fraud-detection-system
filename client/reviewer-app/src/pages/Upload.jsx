import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { Loading } from "./Overview";

const REQUIRED_COLS = [
  "claim_id", "patient_hash", "provider_id",
  "admission_date", "icd10_primary", "hbp_code", "billed_inr",
];

const SINGLE_FIELDS = [
  { key: "claim_id", label: "Claim ID", placeholder: "CLM-2026-000001", required: true },
  { key: "patient_hash", label: "Patient ID", placeholder: "pt_abc123", required: true },
  { key: "provider_id", label: "Hospital ID", placeholder: "H01", required: true },
  { key: "admission_date", label: "Admission date", placeholder: "2026-01-15", required: true, type: "date" },
  { key: "discharge_date", label: "Discharge date", placeholder: "2026-01-18", type: "date" },
  { key: "icd10_primary", label: "Diagnosis code (ICD-10)", placeholder: "I21.0" },
  { key: "icd10_desc", label: "Diagnosis description", placeholder: "Acute myocardial infarction" },
  { key: "hbp_code", label: "Procedure code (HBP)", placeholder: "HBP-C-001" },
  { key: "hbp_desc", label: "Procedure description", placeholder: "Coronary angioplasty" },
  { key: "billed_inr", label: "Billed amount (₹)", placeholder: "45000", required: true, type: "number" },
  { key: "los_days", label: "Length of stay (days)", placeholder: "3", type: "number" },
  { key: "provider_state", label: "Hospital state", placeholder: "MH" },
];

export default function Upload() {
  const [tab, setTab] = useState("csv");
  const [jobs, setJobs] = useState([]);
  const [rev, setRev] = useState(0);
  const { data: jobList, loading: jobsLoading } = useAsync(() => api.getUploadJobs(), [rev]);
  const hasRunning = (jobList || []).some((j) => j.status === "pending" || j.status === "running");

  const refresh = () => setRev((r) => r + 1);

  useEffect(() => {
    if (!hasRunning) return;
    const t = setInterval(() => setRev((r) => r + 1), 3000);
    return () => clearInterval(t);
  }, [hasRunning]);

  return (
    <div className="view">
      <div className="view-head">
        <h2>Upload claims</h2>
        <p>Submit a batch of claims (CSV file) or a single claim manually. The AI will score them and add the results to the review queue automatically.</p>
      </div>

      {/* tabs */}
      <div style={{ display: "flex", gap: 6, background: "var(--hair2)", padding: 4, borderRadius: "var(--r-sm)", width: "fit-content", marginBottom: 20 }}>
        {["csv", "single"].map((t) => (
          <button key={t} onClick={() => setTab(t)} style={{
            fontFamily: "inherit", fontSize: 13, fontWeight: 600, padding: "8px 20px",
            borderRadius: "var(--r-sm)", border: "none", cursor: "pointer",
            background: tab === t ? "linear-gradient(135deg,var(--c1),var(--c2))" : "transparent",
            color: tab === t ? "#fff" : "var(--muted)",
          }}>
            {t === "csv" ? "📄 Batch CSV" : "📝 Single claim"}
          </button>
        ))}
      </div>

      {tab === "csv" ? <CSVUpload onJobCreated={refresh} /> : <SingleUpload onJobCreated={refresh} />}

      {/* jobs list */}
      <div style={{ marginTop: 32 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div style={{ fontWeight: 700, fontSize: 15, color: "var(--ink)" }}>Upload history</div>
          <button onClick={refresh} style={{ background: "none", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "5px 12px", fontSize: 12, color: "var(--muted)", cursor: "pointer", fontFamily: "inherit" }}>
            ↻ Refresh
          </button>
        </div>
        <JobsList jobs={jobList} loading={jobsLoading} onRefresh={refresh} />
      </div>
    </div>
  );
}

/* ── CSV upload ── */
function CSVUpload({ onJobCreated }) {
  const inputRef = useRef();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState("");
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  function onFileChange(e) {
    const f = e.target.files[0];
    if (!f) return;
    setFile(f); setErr(""); setResult(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const lines = ev.target.result.split("\n").filter(Boolean);
      const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
      const missing = REQUIRED_COLS.filter((c) => !headers.includes(c));
      if (missing.length) {
        setErr(`Missing required columns: ${missing.join(", ")}`);
        setPreview(null);
      } else {
        setPreview({ rows: lines.length - 1, headers });
        setErr("");
      }
    };
    reader.readAsText(f);
  }

  async function submit() {
    if (!file || err) return;
    setUploading(true); setErr("");
    try {
      const r = await api.uploadCSV(file);
      setResult(r); setFile(null); setPreview(null);
      if (inputRef.current) inputRef.current.value = "";
      onJobCreated();
    } catch (e) {
      setErr(e.message || "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="card pad">
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>Upload a CSV file</div>
      <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 16, lineHeight: 1.6 }}>
        Your CSV must have these columns: <span style={{ fontFamily: "var(--mono)", fontSize: 12 }}>{REQUIRED_COLS.join(", ")}</span>. Extra columns are ignored.
      </p>

      {/* drop zone */}
      <div
        onClick={() => inputRef.current?.click()}
        style={{ border: "2px dashed var(--hair)", borderRadius: "var(--r-sm)", padding: "36px 20px", textAlign: "center", cursor: "pointer", background: "var(--hair2)", transition: "border-color .15s" }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { const ev = { target: { files: [f] } }; onFileChange(ev); } }}
      >
        <div style={{ fontSize: 32, marginBottom: 8 }}>📄</div>
        <div style={{ fontWeight: 600, color: "var(--ink)", marginBottom: 4 }}>
          {file ? file.name : "Click to choose a CSV, or drag and drop"}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          {file ? `${(file.size / 1024).toFixed(1)} KB` : "Only .csv files"}
        </div>
        <input ref={inputRef} type="file" accept=".csv" onChange={onFileChange} style={{ display: "none" }} />
      </div>

      {/* preview */}
      {preview && !err && (
        <div style={{ marginTop: 12, background: "var(--good-wash)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "10px 14px", fontSize: 13 }}>
          ✓ <b>{preview.rows.toLocaleString()} claims</b> ready to score · {preview.headers.length} columns detected
        </div>
      )}

      {err && (
        <div style={{ marginTop: 12, background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "10px 14px", fontSize: 13 }}>
          ✗ {err}
        </div>
      )}

      {result && (
        <div style={{ marginTop: 12, background: "var(--good-wash)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "10px 14px", fontSize: 13 }}>
          ✓ {result.message} · Job #{result.job_id} · Check progress below.
        </div>
      )}

      <button
        onClick={submit}
        disabled={!file || !!err || uploading}
        style={{
          marginTop: 16, width: "100%", padding: "11px",
          background: !file || err || uploading ? "var(--hair)" : "linear-gradient(135deg,var(--c1),var(--c2))",
          color: !file || err || uploading ? "var(--muted)" : "#fff",
          border: "none", borderRadius: "var(--r-sm)", fontFamily: "inherit",
          fontSize: 14, fontWeight: 700, cursor: !file || err || uploading ? "not-allowed" : "pointer",
        }}
      >
        {uploading ? "Uploading…" : "Start scoring →"}
      </button>

      <p style={{ fontSize: 12, color: "var(--faint)", textAlign: "center", marginTop: 10 }}>
        Scoring runs in the background. Large files may take a few minutes. The queue updates automatically when done.
      </p>
    </div>
  );
}

/* ── single claim form ── */
function SingleUpload({ onJobCreated }) {
  const init = Object.fromEntries(SINGLE_FIELDS.map((f) => [f.key, ""]));
  const [form, setForm] = useState(init);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault(); setErr(""); setBusy(true);
    const missing = SINGLE_FIELDS.filter((f) => f.required && !form[f.key]?.trim());
    if (missing.length) { setErr(`Please fill in: ${missing.map((f) => f.label).join(", ")}`); setBusy(false); return; }
    try {
      const payload = { ...form, billed_inr: parseFloat(form.billed_inr) || 0, los_days: parseInt(form.los_days) || 1 };
      const r = await api.uploadSingle(payload);
      setResult(r); setForm(init);
      onJobCreated();
    } catch (e2) {
      setErr(e2.message || "Submission failed.");
    } finally {
      setBusy(false); }
  }

  const inputStyle = { width: "100%", padding: "8px 12px", fontSize: 13, border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", background: "var(--surface)", color: "var(--ink)", fontFamily: "inherit" };
  const labelStyle = { display: "block", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 4 };

  return (
    <div className="card pad">
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 16 }}>Submit a single claim</div>
      {result && (
        <div style={{ background: "var(--good-wash)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "10px 14px", fontSize: 13, marginBottom: 16 }}>
          ✓ Claim <b>{result.claim_id}</b> queued for scoring (Job #{result.job_id}). Check progress below.
        </div>
      )}
      <form onSubmit={submit}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {SINGLE_FIELDS.map((f) => (
            <div key={f.key}>
              <label style={labelStyle}>{f.label}{f.required && " *"}</label>
              <input
                type={f.type || "text"}
                placeholder={f.placeholder}
                value={form[f.key]}
                onChange={set(f.key)}
                style={inputStyle}
              />
            </div>
          ))}
        </div>
        {err && (
          <div style={{ background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "9px 14px", fontSize: 13, marginTop: 12 }}>
            {err}
          </div>
        )}
        <button type="submit" disabled={busy} style={{ marginTop: 18, padding: "11px 28px", background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.7 : 1 }}>
          {busy ? "Submitting…" : "Submit for scoring →"}
        </button>
      </form>
    </div>
  );
}

/* ── jobs list ── */
function JobsList({ jobs, loading, onRefresh }) {
  if (loading) return <Loading />;
  if (!jobs || jobs.length === 0) return (
    <div style={{ textAlign: "center", color: "var(--muted)", padding: 40, background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r)" }}>
      No uploads yet. Upload a CSV or a single claim above.
    </div>
  );

  const statusColor = { pending: "var(--warn)", running: "var(--a)", done: "var(--good)", failed: "var(--bad)" };
  const statusBg = { pending: "var(--warn-wash)", running: "var(--pill)", done: "var(--good-wash)", failed: "var(--bad-wash)" };
  const statusIcon = { pending: "⏳", running: "⚙️", done: "✅", failed: "❌" };

  return (
    <div className="card">
      <div style={{ overflow: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Job</th><th>Type</th><th>File / Claim</th>
              <th>Uploaded by</th><th>Progress</th><th>Status</th><th>When</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const pct = job.total > 0 ? Math.round(job.scored / job.total * 100) : 0;
              return (
                <tr key={job.id} className="reveal-row">
                  <td className="mono" style={{ fontSize: 12 }}>#{job.id}</td>
                  <td><span style={{ fontSize: 12, fontWeight: 600, color: "var(--muted)" }}>{job.job_type.toUpperCase()}</span></td>
                  <td style={{ fontSize: 12, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{job.filename}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{job.uploaded_by}</td>
                  <td>
                    {job.total > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 120 }}>
                        <div style={{ flex: 1, height: 6, background: "var(--hair)", borderRadius: 4 }}>
                          <div style={{ width: `${pct}%`, height: 6, background: statusColor[job.status] || "var(--a)", borderRadius: 4, transition: "width .3s" }} />
                        </div>
                        <span className="mono" style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>
                          {job.scored}/{job.total}
                        </span>
                      </div>
                    )}
                  </td>
                  <td>
                    <span style={{ fontSize: 12, fontWeight: 700, color: statusColor[job.status], background: statusBg[job.status], padding: "2px 10px", borderRadius: 20 }}>
                      {statusIcon[job.status]} {job.status}
                    </span>
                    {job.error && <div style={{ fontSize: 11, color: "var(--bad)", marginTop: 3, maxWidth: 200 }}>{job.error}</div>}
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>{job.created_at?.slice(0, 16)?.replace("T", " ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
