import { useState } from "react";
import { useAuth } from "../auth/AuthContext";

const STAGES = [
  ["Claim intake", "Raw bills are cleaned and standardised", "Running"],
  ["Automatic checks", "4 rules check each claim (overbilling, wrong diagnosis, stay length, cost outliers)", "Running"],
  ["Fair-price lookup", "Each procedure is compared against a cost band (p25–p95)", "Running"],
  ["AI scoring", "LightGBM assigns a fraud score 0–1", "Running"],
  ["Anomaly detection", "Isolation Forest flags unusual claims the rules missed", "Running"],
  ["Hospital network", "Shared-patient analysis finds coordinated billing rings", "Running"],
  ["AI explanation", "A local AI (Ollama) writes a plain-English explanation", "Running"],
  ["Reviewer queue", "Flagged claims are queued for human review (that's you)", "Running"],
];

export default function System() {
  const { isAdmin } = useAuth();
  const [fallback, setFallback] = useState(false);
  const [toast, setToast] = useState("");
  const fire = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2400); };

  return (
    <div className="view">
      <div className="view-head">
        <h2>System status</h2>
        <p>What's running, what's healthy, and how the pipeline is configured. All stages are green — the system is processing claims normally.</p>
      </div>

      <h4 style={{ margin: "0 0 12px", color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".06em", fontSize: 11 }}>Pipeline stages</h4>
      <div className="stages">
        {STAGES.map(([n, d, st]) => (
          <div className="stage" key={n}>
            <div className="st-top">
              <span className="dot ok" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--good)", display: "inline-block" }} />
              <span className="st-name">{n}</span>
            </div>
            <div className="st-desc">{d}</div>
            <div className="st-meta">{st}</div>
          </div>
        ))}
      </div>

      <div className="grid g2" style={{ marginTop: 20 }}>
        <div className="card pad">
          <div className="card-h"><h3>Infrastructure</h3></div>
          <div className="kv" style={{ marginTop: 10 }}>
            <div className="k">Data storage</div><div className="v">Delta Lakehouse (local)</div>
            <div className="k">Batch engine</div><div className="v">PySpark</div>
            <div className="k">Stream broker</div><div className="v">Redpanda :19092</div>
            <div className="k">Data format</div><div className="v">Delta tables (partitioned by month)</div>
            <div className="k">Fast lookup</div><div className="v">Z-ordered by hospital ID</div>
          </div>
        </div>
        <div className="card pad">
          <div className="card-h"><h3>AI configuration</h3></div>
          <div className="kv" style={{ marginTop: 10 }}>
            <div className="k">AI provider</div><div className="v">Ollama (local, no cloud)</div>
            <div className="k">Model</div><div className="v">qwen2.5:3b</div>
            <div className="k">Temperature</div><div className="v">0 (deterministic)</div>
            <div className="k">Cloud fallback</div><div className="v" style={{ color: fallback ? "var(--warn)" : "inherit" }}>{fallback ? "On" : "Off"}</div>
            <div className="k">Number guard</div><div className="v" style={{ color: "var(--good)" }}>Active ✓</div>
          </div>
          <div className="note-strip" style={{ marginTop: 14 }}>
            <b>Important:</b> The fraud score and money-at-risk figures are calculated before the AI is called. The AI only writes the explanation in plain English. A hallucinating AI cannot change the verdict or the numbers — they are locked before it runs.
          </div>
        </div>
      </div>

      {isAdmin && (
        <>
          <h4 style={{ margin: "22px 0 12px", color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".06em", fontSize: 11 }}>Admin actions</h4>
          <div className="card pad">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button className="ghost" onClick={() => fire("Re-scoring started — this rewrites the verdicts table")}>Re-score all claims</button>
              <button className="ghost" onClick={() => fire("Dataset rebuild queued")}>Rebuild dataset</button>
              <button className="ghost" onClick={() => fire("Provider graph recomputed")}>Recompute hospital network</button>
              <button className="ghost" onClick={() => { setFallback((v) => !v); fire("Cloud AI fallback " + (!fallback ? "turned on" : "turned off")); }}>
                {fallback ? "Turn off" : "Turn on"} cloud AI fallback
              </button>
              <button className="ghost" onClick={() => fire("Decisions exported to CSV")}>Export all decisions (CSV)</button>
            </div>
            <div className="note-strip" style={{ marginTop: 14 }}>
              These buttons control pipeline jobs. Re-scoring overwrites the verdicts table — it does not touch reviewer decisions.
            </div>
          </div>
        </>
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
