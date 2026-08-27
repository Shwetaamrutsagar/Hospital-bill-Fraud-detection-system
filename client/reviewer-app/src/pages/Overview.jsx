import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { money, moneyK, ACTION_LABEL, ACTION_COLOR } from "../lib/format";
import { HBars, Histogram } from "../components/charts";
import { CountUp, Reveal, Skeleton } from "../lib/anim";

export default function Overview() {
  const { data, loading, error } = useAsync(() => api.overview(), []);
  if (loading) return <OverviewSkeleton />;
  if (error) return <ErrorBox error={error} />;

  const { summary: m, scoreDist, routing, patterns, topProviders } = data;
  const distColors = scoreDist.counts.map((_, i) =>
    i < 3 ? "var(--good)" : i < 7 ? "var(--warn)" : "var(--bad)"
  );

  return (
    <div className="view">
      <div className="view-head">
        <h2>Overview</h2>
        <p>A summary of all claims processed today — what was approved automatically, what needs your attention, and where the money is.</p>
      </div>

      <div className="grid g4">
        <Reveal index={0}><Kpi emoji="🏥" label="Claims checked" val={<CountUp value={m.total} />} sub={`across ${m.providers} hospitals`} delta="+4.2%" up /></Reveal>
        <Reveal index={1}><Kpi emoji="🚩" label="Need a reviewer" val={<CountUp value={m.flagged} />} sub={<><b>{m.flagPct}%</b> of all claims</>} delta="11.5%" /></Reveal>
        <Reveal index={2}><Kpi emoji="💰" label="Money at risk" val={<CountUp value={m.excess} format={moneyK} />} sub="could be recovered if upheld" delta="+8.1%" up /></Reveal>
        <Reveal index={3}><Kpi emoji="⚠️" label="Suspected fraud rate" val={<CountUp value={m.excessPct} format={(n) => n.toFixed(1) + "%"} />} sub={`of ${moneyK(m.billed)} billed`} delta="+0.6%" /></Reveal>
      </div>

      <div className="grid g3-2" style={{ marginTop: 16 }}>
        <Reveal index={4}>
          <div className="card pad hover">
            <div className="card-h"><h3>How suspicious are the claims?</h3><span className="q">score spread</span></div>
            <p className="cap">Most claims score near zero (clean). A small tail on the right is suspicious — that's what the AI flags.</p>
            <Histogram counts={scoreDist.counts} labels={scoreDist.labels} colors={distColors} />
            <div className="legendbars">
              <span><i style={{ background: "var(--good)" }} />Looks clean</span>
              <span><i style={{ background: "var(--warn)" }} />Uncertain</span>
              <span><i style={{ background: "var(--bad)" }} />Suspicious</span>
            </div>
          </div>
        </Reveal>
        <Reveal index={5}>
          <div className="card pad hover">
            <div className="card-h"><h3>What happens to each claim?</h3><span className="q">routing</span></div>
            <p className="cap">Most claims are approved automatically. Only risky ones reach a reviewer.</p>
            <HBars labelW={150} rows={routing.map((r) => ({ label: ACTION_LABEL[r.action], v: r.count, color: ACTION_COLOR[r.action] }))} />
          </div>
        </Reveal>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Reveal index={6}>
          <div className="card pad hover">
            <div className="card-h"><h3>Why are claims being flagged?</h3><span className="q">rule findings</span></div>
            <p className="cap">The AI checks four things automatically. Here's what it found.</p>
            <HBars rows={patterns.map((p) => ({
              label: p.pattern, v: p.count,
              vlabel: `${p.count} · ${moneyK(p.excess)}`,
              color: "var(--a)"
            }))} />
          </div>
        </Reveal>
        <Reveal index={7}>
          <div className="card pad hover">
            <div className="card-h"><h3>Hospitals with most issues</h3><span className="q">by money at risk</span></div>
            <p className="cap">Top 10 by flagged excess.</p>
            <div style={{ maxHeight: 300, overflow: "auto" }}>
              <table>
                <thead><tr><th>Hospital</th><th className="r">At risk ₹</th><th className="r">Flag rate</th></tr></thead>
                <tbody>
                  {topProviders.map((p, i) => (
                    <tr key={p.provider_id} className="reveal-row" style={{ animationDelay: `${i * 35}ms` }}>
                      <td>
                        <span className="mono">{p.provider_id}</span>
                        {p.is_ring && <span className="pill red" style={{ marginLeft: 6, padding: "1px 6px", fontSize: 10 }}>ring</span>}
                      </td>
                      <td className="r mono">{money(p.excess)}</td>
                      <td className="r mono">{Math.round(p.flag_rate * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Reveal>
      </div>
    </div>
  );
}

export function Kpi({ emoji, label, val, sub, delta, up }) {
  return (
    <div className="card pad kpi hover">
      <span className="kpi-delta" style={{ color: up ? "var(--good)" : "var(--bad)", background: up ? "var(--good-wash)" : "var(--bad-wash)" }}>{up ? "▲" : "▼"} {delta}</span>
      <span className="kpi-emoji">{emoji}</span>
      <div className="kpi-label">{label}</div>
      <div className="kpi-val">{val}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="view">
      <div className="view-head"><h2>Overview</h2><p>Loading latest data…</p></div>
      <div className="grid g4">
        {[0,1,2,3].map((i) => (
          <div className="card pad kpi" key={i}>
            <Skeleton w="40%" h={11} style={{ marginBottom: 10 }} />
            <Skeleton w="28px" h={28} style={{ borderRadius: "50%", marginBottom: 10 }} />
            <Skeleton w="55%" h={11} />
            <div style={{ marginTop: 8 }}><Skeleton w="45%" h={24} /></div>
          </div>
        ))}
      </div>
      <div className="grid g3-2" style={{ marginTop: 16 }}>
        {[0,1].map((i) => (
          <div className="card pad" key={i}><Skeleton w="100%" h={180} r={10} /></div>
        ))}
      </div>
    </div>
  );
}

export function Loading() {
  return <div className="view" style={{ display: "grid", placeItems: "center", minHeight: 300 }}><span className="spinner" /></div>;
}
export function ErrorBox({ error }) {
  return <div className="view"><div style={{ textAlign: "center", color: "var(--muted)", padding: 40 }}>{error?.message || "Something went wrong."}</div></div>;
}
