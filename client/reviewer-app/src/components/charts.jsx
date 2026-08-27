import { scoreColor } from "../lib/format";

export function ScoreMeter({ score }) {
  const lit = Math.round(score * 8);
  const col = scoreColor(score);
  return (
    <span className="meter">
      {Array.from({ length: 8 }).map((_, i) => (
        <i key={i} style={i < lit ? { background: col } : undefined} />
      ))}
      <span className="score-num" style={{ color: col }}>{score.toFixed(2)}</span>
    </span>
  );
}

export function HBars({ rows, labelW = 140, rh = 34, w = 520 }) {
  const max = Math.max(...rows.map((r) => r.v), 1);
  const h = rows.length * rh + 8;
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMinYMin meet">
      {rows.map((r, i) => {
        const y = i * rh + 4;
        const bw = (r.v / max) * (w - labelW - 70);
        return (
          <g key={i}>
            <text x="0" y={y + rh / 2 + 4} fontSize="12.5" fill="var(--ink)" fontFamily="var(--font-ui)">{r.label}</text>
            <rect className="bar-grow-x" style={{ animationDelay: `${i * 80}ms` }} x={labelW} y={y + 6} width={Math.max(bw, 1)} height={rh - 14} rx="4" fill={r.color || "var(--teal)"} />
            <text x={labelW + bw + 8} y={y + rh / 2 + 4} fontSize="12" fill="var(--muted)" fontFamily="var(--font-mono)">
              {r.vlabel != null ? r.vlabel : r.v}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Histogram({ counts, labels, colors }) {
  const w = 520, h = 230, pad = 30;
  const bw = (w - pad - 10) / counts.length;
  const max = Math.max(...counts, 1);
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`}>
      {counts.map((c, i) => {
        const bh = (c / max) * (h - 50), x = pad + i * bw, y = h - 30 - bh;
        return (
          <g key={i}>
            <rect className="bar-grow" style={{ animationDelay: `${i * 45}ms` }} x={x + 2} y={y} width={bw - 4} height={bh} rx="3" fill={colors[i]} />
            {c > 0 && <text x={x + bw / 2} y={y - 4} fontSize="10" textAnchor="middle" fill="var(--muted)" fontFamily="var(--font-mono)">{c}</text>}
          </g>
        );
      })}
      {labels.map((l, i) => i % 2 === 0 && (
        <text key={i} x={pad + i * bw + bw / 2} y={h - 12} fontSize="9.5" textAnchor="middle" fill="var(--faint)" fontFamily="var(--font-mono)">{l.split("-")[0]}</text>
      ))}
      <line x1={pad} y1={h - 30} x2={w - 6} y2={h - 30} stroke="var(--hair)" />
    </svg>
  );
}

export function DriverBars({ drivers }) {
  const w = 440, rh = 26, h = drivers.length * rh + 6, mid = w * 0.42;
  const maxAbs = Math.max(...drivers.map((d) => Math.abs(d.contribution)), 0.01);
  return (
    <svg width="100%" viewBox={`0 0 ${w} ${h}`}>
      <line x1={mid} y1="0" x2={mid} y2={h} stroke="var(--hair)" />
      {drivers.map((dr, i) => {
        const y = i * rh + 3, bw = (Math.abs(dr.contribution) / maxAbs) * (w - mid - 90);
        const pos = dr.contribution >= 0;
        return (
          <g key={i}>
            <rect className="bar-grow-x" style={{ transformOrigin: pos ? "left" : "right", animationDelay: `${i * 70}ms` }} x={pos ? mid : mid - bw} y={y + 5} width={Math.max(bw, 1)} height={rh - 12} rx="3" fill={pos ? "var(--red)" : "var(--green)"} />
            <text x={pos ? mid - 6 : mid + 6} y={y + rh / 2 + 3} textAnchor={pos ? "end" : "start"} fontSize="11.5" fill="var(--ink)" fontFamily="var(--font-ui)">{dr.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function ProviderNetwork({ providers, edges }) {
  const ring = new Set(providers.filter((p) => p.is_ring).map((p) => p.provider_id));
  const inEdge = new Set();
  edges.forEach((e) => { inEdge.add(e.a); inEdge.add(e.b); });
  ring.forEach((r) => inEdge.add(r));
  const nodes = providers.filter((p) => inEdge.has(p.provider_id));
  const W = 560, H = 440, cx = W / 2, cy = H / 2;
  const ringNodes = nodes.filter((n) => n.is_ring);
  const other = nodes.filter((n) => !n.is_ring);
  const pos = {};
  ringNodes.forEach((n, i) => {
    const a = (i / Math.max(ringNodes.length, 1)) * 2 * Math.PI;
    pos[n.provider_id] = [cx - 90 + Math.cos(a) * 46, cy + Math.sin(a) * 46];
  });
  other.forEach((n, i) => {
    const a = (i / Math.max(other.length, 1)) * 2 * Math.PI;
    pos[n.provider_id] = [cx + 70 + Math.cos(a) * 150, cy + Math.sin(a) * 150];
  });
  const deg = {};
  edges.forEach((e) => { deg[e.a] = (deg[e.a] || 0) + e.weight; deg[e.b] = (deg[e.b] || 0) + e.weight; });
  const maxW = Math.max(...edges.map((e) => e.weight), 1);
  return (
    <svg className="fade-in" width="100%" viewBox={`0 0 ${W} ${H}`}>
      {edges.map((e, i) => {
        if (!pos[e.a] || !pos[e.b]) return null;
        const [x0, y0] = pos[e.a], [x1, y1] = pos[e.b];
        const isRing = ring.has(e.a) && ring.has(e.b);
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke={isRing ? "var(--ring)" : "#c3ccd3"} strokeWidth={0.6 + (e.weight / maxW) * 3} opacity={isRing ? 0.8 : 0.5} />;
      })}
      {nodes.map((n) => {
        const [x, y] = pos[n.provider_id];
        const r = 9 + Math.min(deg[n.provider_id] || 0, 40) * 0.28;
        const col = n.is_ring ? "var(--red)" : "var(--teal)";
        return (
          <g key={n.provider_id}>
            <circle cx={x} cy={y} r={r} fill={col} stroke="#fff" strokeWidth="1.5" />
            {(n.is_ring || r > 14) && (
              <text x={x} y={y - r - 4} textAnchor="middle" fontSize="10" fill={n.is_ring ? "var(--ring)" : "var(--muted)"} fontWeight="600" fontFamily="var(--font-mono)">{n.provider_id}</text>
            )}
            <title>{`${n.provider_id} · ${n.city} · ${n.tier}\nring risk ${n.ring_risk} · community ${n.community_id}\n${deg[n.provider_id] || 0} shared-patient links`}</title>
          </g>
        );
      })}
    </svg>
  );
}
