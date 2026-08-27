import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { useAuth } from "../auth/AuthContext";
import { money } from "../lib/format";
import { CountUp, Reveal } from "../lib/anim";
import { Loading, ErrorBox, Kpi } from "./Overview";

export default function Decisions() {
  const { user } = useAuth();
  const [filter, setFilter] = useState("all");
  const [toast, setToast] = useState("");
  const [rev, setRev] = useState(0);
  const [resetting, setResetting] = useState(null);
  const [confirmReset, setConfirmReset] = useState(null); // claim_id to confirm

  const { data: queueData, loading, error } = useAsync(
    () => api.queue({ mode: "decided", sort: "excess" }),
    [rev]
  );

  const fire = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2400); };

  const all = queueData?.rows || [];
  const mine = all.filter((v) => !v.decision?.by || v.decision?.by === user?.name);
  const shown = filter === "all" ? mine : mine.filter((v) => v.decision?.decision === filter);

  const counts = {
    accepted: mine.filter((v) => v.decision?.decision === "accepted").length,
    rejected: mine.filter((v) => v.decision?.decision === "rejected").length,
    escalated: mine.filter((v) => v.decision?.decision === "escalated").length,
  };
  const totalSaved = mine
    .filter((v) => v.decision?.decision === "rejected")
    .reduce((a, v) => a + +v.estimated_excess_inr, 0);

  async function doReset(claim_id) {
    setResetting(claim_id);
    setConfirmReset(null);
    try {
      await api.resetDecision(claim_id);
      fire(`Decision reset — claim is back in the open queue`);
      setRev((r) => r + 1);
    } catch (e) {
      fire(`Error: ${e.message}`);
    } finally {
      setResetting(null);
    }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  return (
    <div className="view">
      <div className="view-head">
        <h2>My decisions</h2>
        <p>Every claim you've reviewed. Changed your mind? Hit Reset to send it back to the open queue and decide again.</p>
      </div>

      {/* KPI cards */}
      <div className="grid g4">
        <Reveal index={0}><Kpi emoji="✅" label="Accepted" val={<CountUp value={counts.accepted} />} sub="claims approved" up /></Reveal>
        <Reveal index={1}><Kpi emoji="❌" label="Rejected" val={<CountUp value={counts.rejected} />} sub="claims denied" /></Reveal>
        <Reveal index={2}><Kpi emoji="⬆️" label="Escalated" val={<CountUp value={counts.escalated} />} sub="sent to fraud team" /></Reveal>
        <Reveal index={3}><Kpi emoji="💰" label="Money rejected" val={<CountUp value={totalSaved} format={money} />} sub="in rejected claims" up /></Reveal>
      </div>

      {/* filter tabs */}
      <div className="card" style={{ marginTop: 16 }}>
        <div style={{ padding: "14px 20px", borderBottom: "1px solid var(--hair)", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8 }}>
            {["all", "accepted", "rejected", "escalated"].map((f) => (
              <button key={f} onClick={() => setFilter(f)} style={{
                fontFamily: "inherit", fontSize: 13, fontWeight: 600, padding: "6px 14px",
                borderRadius: "var(--r-sm)", border: "1px solid var(--hair)", cursor: "pointer",
                background: filter === f ? "linear-gradient(135deg,var(--c1),var(--c2))" : "var(--surface)",
                color: filter === f ? "#fff" : "var(--muted)",
              }}>
                {f === "all" ? `All (${mine.length})` : `${f.charAt(0).toUpperCase() + f.slice(1)} (${counts[f] || 0})`}
              </button>
            ))}
          </div>
          <span style={{ fontSize: 12, color: "var(--muted)" }}>Click Reset to undo a decision</span>
        </div>

        <div style={{ overflow: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Claim</th>
                <th>Hospital</th>
                <th>Fraud score</th>
                <th className="r">Money at risk ₹</th>
                <th>My decision</th>
                <th>Note</th>
                <th>When</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: "center", color: "var(--muted)", padding: 40 }}>
                  {mine.length === 0
                    ? "You haven't made any decisions yet. Head to the Review queue to get started."
                    : "No decisions in this category."}
                </td></tr>
              )}
              {shown.map((v, i) => {
                const dec = v.decision;
                const scoreCol = v.fraud_score >= 0.7 ? "var(--bad)" : v.fraud_score >= 0.5 ? "var(--warn)" : "var(--good)";
                const isResetting = resetting === v.claim_id;
                const isConfirming = confirmReset === v.claim_id;

                return (
                  <tr key={v.claim_id} className="reveal-row" style={{ animationDelay: `${Math.min(i, 15) * 25}ms` }}>
                    <td className="mono" style={{ fontSize: 12 }}>{v.claim_id}</td>
                    <td className="mono">{v.provider_id}</td>
                    <td>
                      <span className="mono" style={{ fontWeight: 700, color: scoreCol }}>
                        {v.fraud_score?.toFixed(2)}
                      </span>
                    </td>
                    <td className="r mono">{money(v.estimated_excess_inr)}</td>
                    <td>
                      {dec?.decision && (
                        <span className={"pill " + (dec.decision === "accepted" ? "green" : dec.decision === "rejected" ? "red" : "amber")}>
                          {dec.decision}
                        </span>
                      )}
                    </td>
                    <td style={{ color: "var(--muted)", fontSize: 12, maxWidth: 180 }}>
                      {dec?.note || <span style={{ color: "var(--faint)" }}>—</span>}
                    </td>
                    <td className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>
                      {dec?.ts?.slice(0, 10) || "—"}
                    </td>
                    <td>
                      {isConfirming ? (
                        /* confirm row */
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <span style={{ fontSize: 12, color: "var(--muted)", whiteSpace: "nowrap" }}>Sure?</span>
                          <button
                            onClick={() => doReset(v.claim_id)}
                            style={{ background: "var(--bad)", color: "#fff", border: "none", padding: "4px 10px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                            Yes, reset
                          </button>
                          <button
                            onClick={() => setConfirmReset(null)}
                            style={{ background: "var(--surface)", color: "var(--muted)", border: "1px solid var(--hair)", padding: "4px 10px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 12, cursor: "pointer" }}>
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={isResetting}
                          onClick={() => setConfirmReset(v.claim_id)}
                          style={{
                            background: "var(--warn-wash)", color: "var(--warn)",
                            border: "1px solid var(--hair)", padding: "5px 12px",
                            borderRadius: "var(--r-sm)", fontFamily: "inherit",
                            fontSize: 12, fontWeight: 700, cursor: isResetting ? "not-allowed" : "pointer",
                            opacity: isResetting ? 0.5 : 1, whiteSpace: "nowrap",
                          }}>
                          {isResetting ? "Resetting…" : "↺ Reset"}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
