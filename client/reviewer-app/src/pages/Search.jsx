import { useState } from "react";
import { api } from "../api/client";
import { money, ACTION_COLOR, scoreColor } from "../lib/format";
import { ScoreMeter } from "../components/charts";
import { Loading, ErrorBox } from "./Overview";

const ACTION_SHORT = {
  AUTO_APPROVE: "Auto-approved",
  REVIEW_IF_CAPACITY: "Review if time allows",
  HUMAN_REVIEW: "Needs review",
  HOLD_AND_ROUTE_TO_SIU: "Hold — send to fraud team",
};

export default function Search() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [claim, setClaim] = useState(null);
  const [claimLoading, setClaimLoading] = useState(false);

  async function doSearch() {
    if (!query.trim()) return;
    setLoading(true); setError(null); setResults(null); setSelected(null); setClaim(null);
    try {
      // search by provider or claim ID prefix — use queue API with provider filter
      const q = query.trim().toUpperCase();
      const byProv = await api.queue({ mode: "all", sort: "excess", provider: q });
      // also try exact claim ID
      let byId = null;
      if (q.startsWith("CLM")) {
        try { byId = await api.claim(q); } catch {}
      }
      const rows = byProv.rows || [];
      if (byId && !rows.find((r) => r.claim_id === byId.claim_id)) rows.unshift(byId);
      setResults(rows);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  async function openClaim(id) {
    setSelected(id); setClaim(null); setClaimLoading(true);
    try { setClaim(await api.claim(id)); } catch {} finally { setClaimLoading(false); }
  }

  return (
    <div className="view">
      <div className="view-head">
        <h2>Search claims</h2>
        <p>Look up any claim by its ID, or find all claims from a specific hospital by entering the hospital code (e.g. H01).</p>
      </div>

      <div className="search-box">
        <input
          type="text"
          placeholder="Enter a claim ID (CLM-2026-...) or hospital code (H01)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && doSearch()}
        />
        <button onClick={doSearch}>Search</button>
      </div>

      {loading && <Loading />}
      {error && <ErrorBox error={error} />}

      {results && (
        <>
          <p style={{ color: "var(--muted)", fontSize: 13, marginBottom: 12 }}>
            {results.length === 0 ? `No claims found for "${query}".` : `${results.length} claim${results.length > 1 ? "s" : ""} found for "${query}"`}
          </p>
          {results.length > 0 && (
            <div className="card">
              <div style={{ maxHeight: 360, overflow: "auto" }}>
                <table>
                  <thead>
                    <tr><th>Claim</th><th>Hospital</th><th>Score</th><th className="r">At risk ₹</th><th>Recommendation</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {results.map((v) => (
                      <tr key={v.claim_id} className={"clickable" + (v.claim_id === selected ? " sel" : "")} onClick={() => openClaim(v.claim_id)}>
                        <td>
                          <span className="rail" style={{ background: scoreColor(v.fraud_score) }} />
                          <span className="mono" style={{ fontSize: 12 }}>{v.claim_id}</span>
                        </td>
                        <td className="mono">{v.provider_id}</td>
                        <td><ScoreMeter score={v.fraud_score} /></td>
                        <td className="r mono">{money(v.estimated_excess_inr)}</td>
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

          {claimLoading && <div style={{ marginTop: 16 }}><Loading /></div>}
          {claim && !claimLoading && (
            <div className="card pad" style={{ marginTop: 16 }}>
              <div className="card-h">
                <h3 className="mono">{claim.claim_id}</h3>
                {claim.diagnosis && <span className="tag">{claim.diagnosis}</span>}
              </div>
              <div className="money3">
                <div className="m-cell"><div className="lbl">Billed</div><div className="val">{money(claim.billed_total_inr)}</div></div>
                <div className="m-cell"><div className="lbl">Justified</div><div className="val" style={{ color: "var(--good)" }}>{money(claim.justified_total_inr)}</div></div>
                <div className="m-cell"><div className="lbl">At risk</div><div className="val" style={{ color: "var(--bad)" }}>{money(claim.estimated_excess_inr)}</div></div>
              </div>
              {claim.verdict_json?.explanation && (
                <div className="explain" style={{ marginTop: 12 }}>{claim.verdict_json.explanation}</div>
              )}
              <div style={{ marginTop: 12, display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div className="sig" style={{ flex: 1, minWidth: 180 }}>
                  <span className="k">Hospital</span><span className="v mono">{claim.provider_id}</span>
                </div>
                <div className="sig" style={{ flex: 1, minWidth: 180 }}>
                  <span className="k">Ring risk</span>
                  <span className="v" style={{ color: claim.ring_risk >= 0.7 ? "var(--bad)" : "inherit" }}>{(+claim.ring_risk).toFixed(2)}</span>
                </div>
                <div className="sig" style={{ flex: 1, minWidth: 180 }}>
                  <span className="k">Admitted</span><span className="v">{claim.admitted_ts || "—"}</span>
                </div>
                <div className="sig" style={{ flex: 1, minWidth: 180 }}>
                  <span className="k">Decision</span>
                  <span className="v">
                    {claim.decision
                      ? <span className={"pill " + (claim.decision.decision === "accepted" ? "green" : claim.decision.decision === "rejected" ? "red" : "amber")}>{claim.decision.decision} by {claim.decision.by}</span>
                      : <span className="pill gray">open</span>}
                  </span>
                </div>
              </div>
              <p style={{ marginTop: 12, fontSize: 12.5, color: "var(--muted)" }}>
                To make a decision on this claim, find it in the <a href="/queue" style={{ color: "var(--a)", fontWeight: 600 }}>Review queue</a>.
              </p>
            </div>
          )}
        </>
      )}

      {!results && !loading && (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: "60px 0" }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🔍</div>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Search for a claim or hospital</div>
          <div style={{ fontSize: 13 }}>Type a claim ID or hospital code above and press Enter</div>
        </div>
      )}
    </div>
  );
}
