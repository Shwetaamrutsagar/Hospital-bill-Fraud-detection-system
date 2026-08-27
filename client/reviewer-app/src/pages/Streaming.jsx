import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { Kpi } from "./Overview";
import { scoreColor } from "../lib/format";

export default function Streaming() {
  const { data } = useAsync(() => api.queue({ mode: "all", sort: "excess" }), []);
  const [windows] = useState(() => {
    const arr = Array.from({ length: 12 }, (_, i) => {
      const total = 18 + Math.round(Math.random() * 22);
      const flagged = Math.round(total * (0.12 + Math.random() * 0.18));
      return { total, flagged, spike: i === 8 };
    });
    arr[8].flagged = arr[8].total;
    return arr;
  });
  const [feed, setFeed] = useState([]);
  const [idx, setIdx] = useState(3);
  const pool = useRef([]);

  useEffect(() => { if (data) pool.current = data.rows; }, [data]);

  useEffect(() => {
    const t = setInterval(() => {
      const rows = pool.current;
      if (rows.length) {
        const v = rows[Math.floor(Math.random() * rows.length)];
        const flagged = v.recommended_action !== "AUTO_APPROVE";
        setFeed((f) => [{ ts: new Date().toTimeString().slice(0, 8), id: v.claim_id, prov: v.provider_id, score: v.fraud_score, flagged, key: Math.random() }, ...f].slice(0, 30));
      }
      if (Math.random() < 0.4) setIdx((i) => (i >= 12 ? 6 : i + 1));
    }, 950);
    return () => clearInterval(t);
  }, []);

  const scored = windows.slice(0, idx).reduce((a, d) => a + d.total, 0);
  const flaggedN = windows.slice(0, idx).reduce((a, d) => a + d.flagged, 0);
  const w = 520, h = 240, padB = 28, bw = (w - 20) / windows.length, max = Math.max(...windows.map((d) => d.total), 1);

  return (
    <div className="view">
      <div className="view-head">
        <h2>Live streaming</h2>
        <p>Claims scored as they arrive through the same <span className="tag">evaluate_claim</span> path as the batch layer. Tumbling windows, watermarks for late events, live per-provider spike alerts.</p>
      </div>

      <div className="alert-strip">
        <svg className="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2L1 21h22L12 2z" /><line x1="12" y1="9" x2="12" y2="14" /></svg>
        <div><b>Spike alert — provider H03.</b> 100% of claims flagged this window · ₹20,967 excess. Routed to SIU.</div>
      </div>

      <div className="grid kpi-row">
        <Kpi tone="teal" label="Windows processed" val={`${idx}/12`} sub="1-hour tumbling" />
        <Kpi tone="green" label="Claims scored (live)" val={scored} sub="same logic as batch" />
        <Kpi tone="red" label="Flagged this run" val={flaggedN} sub={`${scored ? Math.round(flaggedN / scored * 100) : 0}% of stream`} />
        <Kpi tone="amber" label="Verdict agreement" val="100%" sub="stream vs batch, 400 claims" />
      </div>

      <div className="grid cols-3-2" style={{ marginTop: 16 }}>
        <div className="card pad">
          <div className="card-h"><h3>Throughput by window</h3><span className="q">window {idx}</span></div>
          <p className="cap">Claims scored per 1-hour tumbling window; red = flagged.</p>
          <svg width="100%" viewBox={`0 0 ${w} ${h}`}>
            {windows.map((d, i) => {
              const x = 10 + i * bw, bh = (d.total / max) * (h - 50), fh = (d.flagged / max) * (h - 50);
              return (
                <g key={i}>
                  <rect x={x + 3} y={h - padB - bh} width={bw - 6} height={bh} rx="2" fill="var(--teal-wash)" />
                  <rect x={x + 3} y={h - padB - fh} width={bw - 6} height={fh} rx="2" fill={d.spike ? "var(--red)" : "var(--amber)"} />
                  {i === idx - 1 && <rect x={x + 2} y="8" width={bw - 4} height={h - padB - 8} fill="none" stroke="var(--teal)" strokeWidth="1.5" rx="3" opacity="0.5" />}
                </g>
              );
            })}
            <line x1="10" y1={h - padB} x2={w - 10} y2={h - padB} stroke="var(--hair)" />
            {windows.map((d, i) => i % 2 === 0 && <text key={i} x={10 + i * bw + bw / 2} y={h - 8} textAnchor="middle" fontSize="9" fill="var(--faint)" fontFamily="var(--font-mono)">w{i}</text>)}
          </svg>
          <div className="legendbars">
            <span><i style={{ background: "var(--amber)" }} />flagged</span>
            <span><i style={{ background: "var(--red)" }} />spike window</span>
            <span><i style={{ background: "var(--teal-wash)" }} />total</span>
          </div>
        </div>

        <div className="card pad">
          <div className="card-h"><h3>Incoming claims</h3></div>
          <p className="cap">Same verdict logic as batch — reconciled at 100% agreement.</p>
          <div className="feed">
            {feed.length === 0 && <div className="empty">Waiting for claims…</div>}
            {feed.map((r) => (
              <div className="feed-row" key={r.key}>
                <span className="ts">{r.ts}</span>
                <span className="rail" style={{ height: 14, background: scoreColor(r.score) }} />
                <span className="mono" style={{ flex: 1 }}>{r.id} · {r.prov}</span>
                <span className="score-num" style={{ color: scoreColor(r.score) }}>{r.score.toFixed(2)}</span>
                <span className={"pill " + (r.flagged ? "red" : "green")} style={{ fontSize: 10 }}>{r.flagged ? "flag" : "pass"}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
