import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { useAuth } from "../auth/AuthContext";
import { money, moneyK, ACTION_COLOR, scoreColor, sevColor } from "../lib/format";
import { ScoreMeter, DriverBars } from "../components/charts";
import { Loading, ErrorBox } from "./Overview";

// Plain-English action labels
const ACTION_SHORT = {
  AUTO_APPROVE: "Auto-approved",
  REVIEW_IF_CAPACITY: "Review if time allows",
  HUMAN_REVIEW: "Needs review",
  HOLD_AND_ROUTE_TO_SIU: "Hold — send to fraud team",
};

export default function Queue() {
  const [filters, setFilters] = useState({ mode: "needs_review", sort: "excess", minScore: 0, minExcess: 0, provider: "" });
  const [selected, setSelected] = useState(null);
  const [toast, setToast] = useState("");
  const [rev, setRev] = useState(0);
  const { data, loading, error } = useAsync(() => api.queue(filters), [JSON.stringify(filters), rev]);
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <div className="view">
      <div className="view-head">
        <h2>Review queue</h2>
        <p>Claims the AI has flagged, sorted by the highest money at risk. Click a row to see the full evidence and record your decision.</p>
      </div>

      <div className="filters">
        <div className="field"><label>Show</label>
          <select value={filters.mode} onChange={(e) => set("mode", e.target.value)}>
            <option value="needs_review">Still open</option>
            <option value="all">All claims</option>
            <option value="decided">Already decided</option>
          </select>
        </div>
        <div className="field"><label>Sort by</label>
          <select value={filters.sort} onChange={(e) => set("sort", e.target.value)}>
            <option value="excess">Highest money at risk</option>
            <option value="score">Highest fraud score</option>
            <option value="findings">Most issues found</option>
          </select>
        </div>
        <div className="field">
          <label>Min score <span className="rng-val">{(+filters.minScore).toFixed(2)}</span></label>
          <input type="range" min="0" max="1" step="0.05" value={filters.minScore} onChange={(e) => set("minScore", +e.target.value)} />
        </div>
        <div className="field"><label>Min risk ₹</label>
          <input type="number" step="5000" value={filters.minExcess} onChange={(e) => set("minExcess", +e.target.value)} />
        </div>
        <div className="field"><label>Hospital ID</label>
          <input type="text" placeholder="e.g. H01" value={filters.provider} onChange={(e) => set("provider", e.target.value)} />
        </div>
        {data && (
          <div className="field" style={{ marginLeft: "auto" }}>
            <label>&nbsp;</label>
            <span style={{ color: "var(--muted)", fontSize: 12.5 }}>
              {data.summary.inView} showing · <b style={{ color: "var(--ink)" }}>{data.summary.outstanding}</b> open · {moneyK(data.summary.stake)} at risk
            </span>
          </div>
        )}
      </div>

      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {data && (
        <div className="card">
          <div style={{ maxHeight: 380, overflow: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Claim</th><th>Hospital</th><th>Fraud score</th>
                  <th className="r">Money at risk ₹</th><th>Issues found</th>
                  <th>Recommendation</th><th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: "center", color: "var(--muted)", padding: 40 }}>No claims match these filters.</td></tr>
                )}
                {data.rows.map((v, i) => (
                  <tr
                    key={v.claim_id}
                    className={"clickable reveal-row" + (v.claim_id === selected ? " sel" : "")}
                    style={{ animationDelay: `${Math.min(i, 20) * 22}ms` }}
                    onClick={() => setSelected(v.claim_id)}
                  >
                    <td>
                      <span className="rail" style={{ background: scoreColor(v.fraud_score) }} />
                      <span className="mono" style={{ fontSize: 12 }}>{v.claim_id}</span>
                    </td>
                    <td><span className="mono">{v.provider_id}</span></td>
                    <td><ScoreMeter score={v.fraud_score} /></td>
                    <td className="r mono">{money(v.estimated_excess_inr)}</td>
                    <td className="r mono">
                      {v.n_findings}
                      {v.n_high_severity > 0 && <span style={{ color: "var(--bad)", marginLeft: 4 }}>▲{v.n_high_severity} high</span>}
                    </td>
                    <td><span style={{ color: ACTION_COLOR[v.recommended_action], fontWeight: 700, fontSize: 12 }}>{ACTION_SHORT[v.recommended_action]}</span></td>
                    <td>
                      {v.decision
                        ? <span className={"pill " + (v.decision.decision === "accepted" ? "green" : v.decision.decision === "rejected" ? "red" : "amber")}>{v.decision.decision}</span>
                        : <span className="pill gray">open</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {selected && (
        <ClaimDetail
          id={selected}
          onDecision={(msg) => { setToast(msg); setRev((r) => r + 1); setTimeout(() => setToast(""), 2400); }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function ClaimDetail({ id, onDecision }) {
  const { user } = useAuth();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: v, loading, error, reload } = useAsync(() => api.claim(id), [id]);

  if (loading) return <div className="side-card" style={{ marginTop: 16 }}><span className="spinner" /></div>;
  if (error || !v) return <ErrorBox error={error || { message: "Claim not found." }} />;

  const ev = v.verdict_json?.evidence || {};
  const drivers = (ev.shap_top_features || []).slice(0, 6);
  const findings = ev.rules_baseline || [];
  const lines = v.verdict_json?.line_adjudication || [];
  const cites = v.verdict_json?.citations || [];
  const audit = v.verdict_json?.audit || {};

  async function decide(decision) {
    setBusy(true);
    try {
      await api.saveDecision(id, decision, note, user.name);
      onDecision(`Claim ${id} marked as ${decision}`);
      reload();
    } finally { setBusy(false); }
  }

  return (
    <div className="detail">
      <div className="card pad">
        <div className="card-h">
          <h3 className="mono" style={{ fontSize: 15 }}>{v.claim_id}</h3>
          {v.diagnosis && <span className="tag">{v.diagnosis}</span>}
        </div>

        <div className="money3">
          <div className="m-cell"><div className="lbl">Billed amount</div><div className="val">{money(v.billed_total_inr)}</div></div>
          <div className="m-cell"><div className="lbl">Justified amount</div><div className="val" style={{ color: "var(--good)" }}>{money(v.justified_total_inr)}</div></div>
          <div className="m-cell"><div className="lbl">Money at risk</div><div className="val" style={{ color: "var(--bad)" }}>{money(v.estimated_excess_inr)}</div></div>
        </div>

        <div className="detail-section">What the AI found</div>
        <div className="explain">{v.verdict_json?.explanation || "No explanation available."}</div>

        {drivers.length > 0 && (<>
          <div className="detail-section">What pushed the score up or down</div>
          <DriverBars drivers={drivers} />
          <div className="legendbars" style={{ marginTop: 8 }}>
            <span><i style={{ background: "var(--bad)" }} />Pushed score up (more suspicious)</span>
            <span><i style={{ background: "var(--good)" }} />Pulled score down (less suspicious)</span>
          </div>
        </>)}

        {findings.length > 0 && (<>
          <div className="detail-section">Specific issues found ({findings.length})</div>
          {findings.map((f, i) => (
            <div className="finding" key={i}>
              <span className="fdot" style={{ background: sevColor(f.severity) }} />
              <div>
                <span className="tag">{f.rule}</span>
                {" "}<span style={{ color: sevColor(f.severity), fontWeight: 700, fontSize: 12 }}>{f.severity} severity</span>
                {" · "}line {f.line_no}<br />
                <span style={{ color: "var(--muted)", fontSize: 12 }}>{f.reason} — {money(f.excess_inr)} over limit</span>
              </div>
            </div>
          ))}
        </>)}

        {lines.length > 0 && (<>
          <div className="detail-section">Line-by-line breakdown</div>
          <div style={{ maxHeight: 220, overflow: "auto" }}>
            <table>
              <thead><tr><th>Line</th><th>Service</th><th className="r">Billed ₹</th><th className="r">Allowed ₹</th><th>Outcome</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.line}>
                    <td className="mono">{l.line}</td>
                    <td style={{ fontSize: 12 }}>{l.desc || l.reason || "—"}</td>
                    <td className="r mono">{money(l.billed)}</td>
                    <td className="r mono">{money(l.allowed)}</td>
                    <td><span className={"pill " + (l.status === "ALLOWED" ? "green" : l.status === "REDUCED" ? "amber" : "red")}>{l.status.toLowerCase()}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>)}

        {cites.length > 0 && (<>
          <div className="detail-section">Supporting evidence from discharge summary</div>
          {cites.map((c, i) => <div className="cite" key={i}>[{c.finding}] "{c.span}"</div>)}
        </>)}
      </div>

      <div>
        <div className="side-card" style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: 10, fontWeight: 700, fontSize: 13 }}>Risk signals</div>
          <div style={{ marginBottom: 10 }}><ScoreMeter score={v.fraud_score} /></div>
          <div className="sig"><span className="k">Recommended</span><span className="v" style={{ color: ACTION_COLOR[v.recommended_action], fontSize: 12 }}>{ACTION_SHORT[v.recommended_action]}</span></div>
          <div className="sig"><span className="k">AI model score</span><span className="v">{(ev.supervised?.ml_score ?? 0).toFixed(3)}</span></div>
          <div className="sig"><span className="k">Anomaly score</span><span className="v">{(ev.anomaly?.score ?? 0).toFixed(3)}</span></div>
          <div className="sig"><span className="k">Hospital ring risk</span><span className="v" style={{ color: v.ring_risk >= 0.7 ? "var(--bad)" : "inherit" }}>{(+v.ring_risk).toFixed(2)}</span></div>
          {v.history_flags?.length > 0 && (
            <div className="sig"><span className="k">Past flags</span><span className="v" style={{ fontSize: 11, color: "var(--warn)" }}>{v.history_flags.join(", ")}</span></div>
          )}
        </div>

        <div className="side-card" style={{ marginBottom: 16 }}>
          <div style={{ marginBottom: 8, fontWeight: 700, fontSize: 13 }}>Your decision</div>
          {v.decision && (
            <div className="decided-banner">Already {v.decision.decision} by {v.decision.by}</div>
          )}
          <textarea placeholder="Add a note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="btn-row">
            <button className="act accept" disabled={busy} onClick={() => decide("accepted")}>✓ Accept</button>
            <button className="act reject" disabled={busy} onClick={() => decide("rejected")}>✗ Reject</button>
            <button className="act escalate" disabled={busy} onClick={() => decide("escalated")}>↑ Escalate</button>
          </div>
        </div>

        <div className="side-card">
          <div style={{ marginBottom: 8, fontWeight: 700, fontSize: 13 }}>Audit trail</div>
          <div className="audit-text">
            AI model: {audit.llm_model || "—"}<br />
            Temperature: {audit.temperature ?? "—"}<br />
            Explanation source: {audit.reference_delta_versions?.explanation_source || "—"}<br />
            Numeric guard: {audit.reference_delta_versions?.numeric_guard_passed ? "✓ passed" : "—"}<br />
            Patient: {v.patient_hash || "—"}<br />
            Admitted: {v.admitted_ts || "—"}
          </div>
        </div>
      </div>
    </div>
  );
}
