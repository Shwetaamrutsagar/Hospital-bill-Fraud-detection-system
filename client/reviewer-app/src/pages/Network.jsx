import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { ProviderNetwork } from "../components/charts";
import { Loading, ErrorBox } from "./Overview";

export default function Network() {
  const { data, loading, error } = useAsync(() => api.network(), []);
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const { providers, edges } = data;
  const shownIds = new Set();
  edges.forEach((e) => { shownIds.add(e.a); shownIds.add(e.b); });
  providers.filter((p) => p.is_ring).forEach((p) => shownIds.add(p.provider_id));
  const shown = providers.filter((p) => shownIds.has(p.provider_id));
  const ring = shown.filter((p) => p.is_ring).sort((a, b) => b.ring_risk - a.ring_risk);

  return (
    <div className="view">
      <div className="view-head">
        <h2>Provider network</h2>
        <p>Hospitals linked by shared patients. A coordinated ring shows up as a small, tightly connected red cluster — a pattern no single claim can reveal.</p>
      </div>

      <div className="grid cols-net">
        <div className="card pad">
          <div className="card-h"><h3>Shared-patient graph</h3><span className="q">{shown.length} providers · {edges.length} links</span></div>
          <ProviderNetwork providers={providers} edges={edges} />
          <div className="legend">
            <span><span className="sw" style={{ background: "var(--red)" }} /> Ring member (ring risk ≥ 0.7)</span>
            <span><span className="sw" style={{ background: "var(--teal)" }} /> Ordinary provider</span>
            <span>node size = shared-patient links</span>
          </div>
        </div>

        <div>
          <div className="card pad" style={{ marginBottom: 16 }}>
            <div className="card-h"><h3>Ring detection</h3></div>
            <div className="sig"><span className="k">Providers shown</span><span className="v">{shown.length}</span></div>
            <div className="sig"><span className="k">Flagged as ring</span><span className="v" style={{ color: "var(--red)" }}>{ring.length}</span></div>
            <div className="sig"><span className="k">Concentration ratio</span><span className="v">11.0×</span></div>
            <div className="sig"><span className="k">Threshold</span><span className="v">0.70</span></div>
          </div>
          <div className="card pad">
            <div className="card-h"><h3>Ring members</h3></div>
            {ring.length === 0 && <p className="cap" style={{ marginTop: 8 }}>No provider crossed the threshold.</p>}
            {ring.map((n) => (
              <div className="sig" key={n.provider_id}>
                <span className="k mono">{n.provider_id} <span style={{ color: "var(--faint)" }}>{n.city}</span></span>
                <span className="v" style={{ color: "var(--red)" }}>{(+n.ring_risk).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
