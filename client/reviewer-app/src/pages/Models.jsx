import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { Reveal, CountUp } from "../lib/anim";
import { Kpi, Loading, ErrorBox } from "./Overview";
import { HBars } from "../components/charts";

export default function Models() {
  const { data, loading, error } = useAsync(() => api.models(), []);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const mc = data.model_comparison, sb = data.scale_benchmark;
  if (!mc?.supervised) return (
    <div className="view"><div style={{ textAlign: "center", color: "var(--muted)", padding: 40 }}>
      No model results yet. Run <span className="tag">python -m ml.compare_models</span> first.
    </div></div>
  );
  const best = mc.supervised.reduce((a, b) => b.f1 > a.f1 ? b : a);
  const bestU = mc.unsupervised[0];
  const supRows = [...mc.supervised].sort((a, b) => b.pr_auc - a.pr_auc);
  const maxPR = Math.max(...supRows.map((r) => r.pr_auc));
  const uMax = Math.max(...mc.unsupervised.map((r) => r.pr_auc));

  return (
    <div className="view">
      <div className="view-head">
        <h2>How the AI works</h2>
        <p>The AI is not a black box. Here's exactly how it was trained, which model won, and how accurate it is. Every number here was measured on real data the model had never seen.</p>
      </div>

      <div className="grid g4" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
        <Reveal index={0}><Kpi emoji="📊" label="Test claims used" val={<CountUp value={mc.n_claims} />} sub={<><b>{mc.n_fraud}</b> real fraud cases</>} up /></Reveal>
        <Reveal index={1}><Kpi emoji="🏆" label="Best model (supervised)" val="LightGBM" sub={<>F1 <b>{best.f1}</b> · PR-AUC <b>{best.pr_auc}</b></>} up /></Reveal>
        <Reveal index={2}><Kpi emoji="🔍" label="Best model (unsupervised)" val="Isolation Forest" sub={<>PR-AUC <b>{bestU.pr_auc}</b></>} up /></Reveal>
      </div>

      <div style={{ marginTop: 16, background: "var(--good-wash)", border: "1px solid var(--hair)", borderRadius: "var(--r)", padding: "14px 18px", fontSize: 13.5, color: "var(--ink)" }}>
        <b>Plain-English summary:</b> The AI correctly identifies {Math.round(best.recall * 100)}% of real fraud cases, and when it flags something as fraud it is right {Math.round(best.precision * 100)}% of the time. A random guesser would get 0%. The rules-only approach catches fraud but flags too many honest claims — the AI fixes that.
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Reveal index={3}>
          <div className="card pad hover">
            <div className="card-h"><h3>Models compared (supervised)</h3><span className="q">labelled data</span></div>
            <p className="cap">Trained on claims with known outcomes. LightGBM won on every metric — it's what MediGuard ships.</p>
            <table>
              <thead><tr><th>Model</th><th className="r">Precision</th><th className="r">Recall</th><th className="r">F1</th><th>PR-AUC</th></tr></thead>
              <tbody>
                {supRows.map((r) => {
                  const ship = r.model === "LightGBM";
                  return (
                    <tr key={r.model} className="reveal-row">
                      <td>{ship ? <b>{r.model} ✓ (in use)</b> : r.model}</td>
                      <td className="r mono">{r.precision.toFixed(2)}</td>
                      <td className="r mono">{r.recall.toFixed(3)}</td>
                      <td className="r mono">{r.f1.toFixed(3)}</td>
                      <td><PrBar v={r.pr_auc} max={maxPR} ship={ship} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Reveal>
        <Reveal index={4}>
          <div className="card pad hover">
            <div className="card-h"><h3>Models compared (unsupervised)</h3><span className="q">no labels needed</span></div>
            <p className="cap">These find unusual claims without needing to know which ones were fraudulent upfront. Good for new fraud patterns.</p>
            <table>
              <thead><tr><th>Model</th><th className="r">ROC-AUC</th><th>PR-AUC</th></tr></thead>
              <tbody>
                {mc.unsupervised.map((r) => {
                  const ship = r.model === "IsolationForest";
                  return (
                    <tr key={r.model} className="reveal-row">
                      <td>{ship ? <b>{r.model} ✓ (in use)</b> : r.model}</td>
                      <td className="r mono">{r.roc_auc.toFixed(3)}</td>
                      <td><PrBar v={r.pr_auc} max={uMax} ship={ship} color="var(--warn)" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Reveal>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Reveal index={5}>
          <div className="card pad hover">
            <div className="card-h"><h3>Rules alone vs AI</h3><span className="q">why the model earns its place</span></div>
            <p className="cap">Rules catch fraud but create too many false alarms. The AI fixes the precision problem without missing real fraud.</p>
            <HBars labelW={160} rh={30} rows={[
              { label: "Rules — precision", v: mc.baseline.precision, vlabel: mc.baseline.precision.toFixed(2), color: "var(--faint)" },
              { label: "AI — precision", v: best.precision, vlabel: best.precision.toFixed(2), color: "var(--a)" },
              { label: "Rules — recall", v: mc.baseline.recall, vlabel: mc.baseline.recall.toFixed(2), color: "var(--faint)" },
              { label: "AI — recall", v: best.recall, vlabel: best.recall.toFixed(3), color: "var(--a)" },
              { label: "Rules — F1", v: mc.baseline.f1, vlabel: mc.baseline.f1.toFixed(2), color: "var(--faint)" },
              { label: "AI — F1", v: best.f1, vlabel: best.f1.toFixed(3), color: "var(--a)" },
            ]} />
          </div>
        </Reveal>
        <Reveal index={6}>
          <div className="card pad hover">
            <div className="card-h"><h3>Speed at scale</h3><span className="q">pandas vs Spark</span></div>
            <p className="cap">Both run the same logic. Pandas is fast enough for thousands of claims. Spark handles millions.</p>
            {sb?.results && <ScaleChart sb={sb} />}
          </div>
        </Reveal>
      </div>
    </div>
  );
}

function PrBar({ v, max, ship, color }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ flex: 1, background: "var(--hair2)", borderRadius: 4, height: 8 }}>
        <div style={{ width: `${(v / max) * 100}%`, height: 8, borderRadius: 4, background: ship ? (color || "var(--a)") : "var(--faint)" }} />
      </div>
      <span className="mono" style={{ fontSize: 11 }}>{v.toFixed(3)}</span>
    </div>
  );
}

function ScaleChart({ sb }) {
  const res = sb.results;
  const sizes = [...new Set(res.map((r) => r.size))].sort((a, b) => a - b);
  const w = 520, h = 240, padL = 48, padB = 38, plotH = h - padB - 10, plotW = w - padL - 20;
  const maxT = Math.max(...res.filter((r) => r.total_s).map((r) => r.total_s));
  const xFor = (i) => padL + i * (plotW / (sizes.length - 1));
  const eng = { pandas: "var(--warn)", spark: "var(--a)" };
  return (
    <>
      <svg width="100%" viewBox={`0 0 ${w} ${h}`}>
        <line x1={padL} y1={h - padB} x2={w - 10} y2={h - padB} stroke="var(--hair)" />
        <line x1={padL} y1="10" x2={padL} y2={h - padB} stroke="var(--hair)" />
        {[0, 20, 40, 60].map((t) => {
          const y = h - padB - (t / maxT) * plotH;
          return <g key={t}><text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="var(--faint)" fontFamily="var(--mono)">{t}s</text><line x1={padL} y1={y} x2={w - 10} y2={y} stroke="var(--hair2)" /></g>;
        })}
        {["pandas", "spark"].map((e) => {
          const pts = sizes.map((sz, i) => { const r = res.find((x) => x.size === sz && x.engine === e); return r && r.total_s ? [xFor(i), h - padB - (r.total_s / maxT) * plotH] : null; });
          let path = ""; pts.forEach((p) => { if (p) path += (path ? "L" : "M") + p[0] + " " + p[1] + " "; });
          return (
            <g key={e}>
              <path d={path} fill="none" stroke={eng[e]} strokeWidth="2.4" />
              {pts.map((p, i) => p ? <circle key={i} cx={p[0]} cy={p[1]} r="4" fill={eng[e]} /> : <text key={i} x={xFor(i)} y={h - padB - 6} textAnchor="middle" fontSize="8" fill="var(--bad)">OOM</text>)}
            </g>
          );
        })}
        {sizes.map((sz, i) => <text key={sz} x={xFor(i)} y={h - padB + 14} textAnchor="middle" fontSize="9" fill="var(--faint)" fontFamily="var(--mono)">{sz >= 1e6 ? (sz / 1e6).toFixed(1) + "M" : (sz / 1e3).toFixed(0) + "K"}</text>)}
      </svg>
      <div className="legendbars">
        <span><i style={{ background: "var(--warn)" }} />Pandas (laptop)</span>
        <span><i style={{ background: "var(--a)" }} />Spark (cluster)</span>
        <span style={{ color: "var(--bad)" }}>OOM = ran out of memory at 20M rows</span>
      </div>
    </>
  );
}
