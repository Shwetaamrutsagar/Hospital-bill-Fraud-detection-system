"""MediGuard reviewer dashboard — Overview / Queue / Provider Network.

Run:  streamlit run app/dashboard.py

Design rule: every chart answers a question a reviewer actually asks. Nothing here is
decoration. Chart DATA lives in app/analytics.py (tested); this file is layout only.

Single-writer rule (from Step 1) still holds:
  score_all.py writes  reference/verdicts
  this app     writes  reference/decisions
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from config.spark_config import load_config
from app.review_logic import (
    load_decisions as _load_decisions, save_decision as _save_decision,
    build_queue, queue_summary,
)
from app import analytics as A

st.set_page_config(page_title="MediGuard AI", layout="wide",
                   initial_sidebar_state="expanded")

# ---- light-theme palette + a little CSS polish --------------------------------
INK = "#1f2933"; MUTED = "#7b8794"; LINE = "#e4e7eb"
BLUE = "#2b6cb0"; GREEN = "#2f855a"; AMBER = "#c05621"; RED = "#c53030"
BG_CARD = "#f7fafc"

st.markdown(f"""
<style>
  .block-container {{padding-top: 2rem; max-width: 1300px;}}
  h1, h2, h3 {{color: {INK};}}
  [data-testid="stMetricValue"] {{font-size: 1.6rem;}}
  .card {{background:{BG_CARD}; border:1px solid {LINE}; border-radius:10px;
          padding:16px 18px; margin-bottom:8px;}}
  .pill {{display:inline-block; padding:2px 10px; border-radius:12px;
          font-size:0.78rem; font-weight:600;}}
</style>
""", unsafe_allow_html=True)

CFG = load_config()
REF = CFG["paths"]["reference"]


@st.cache_data(show_spinner=False)
def load_verdicts():
    from deltalake import DeltaTable
    try:
        return DeltaTable(f"{REF}/verdicts").to_pyarrow_table().to_pylist()
    except Exception:
        return []


@st.cache_data(show_spinner=False)
def load_corpus_and_risk():
    from deltalake import DeltaTable
    try:
        rows = DeltaTable(CFG["paths"]["corpus"]).to_pyarrow_table().to_pylist()
    except Exception:
        rows = []
    risk = {}
    try:
        for r in DeltaTable(f"{REF}/provider_risk").to_pyarrow_table().to_pylist():
            risk[r["provider_id"]] = r
    except Exception:
        pass
    return rows, risk


def money(x):
    try:
        return f"₹{float(x):,.0f}"
    except (TypeError, ValueError):
        return "—"


verdicts = load_verdicts()
if not verdicts:
    st.error("No verdicts found. Run `python score_all.py` first.")
    st.stop()

decisions = _load_decisions(f"{REF}/decisions")

# ---- sidebar ------------------------------------------------------------------
st.sidebar.title("MediGuard AI")
st.sidebar.caption("Explainable claim-fraud review")
reviewer = st.sidebar.text_input("Reviewer", value="reviewer1")
st.sidebar.divider()
st.sidebar.caption(f"{len(verdicts):,} claims scored · {len(decisions):,} decided")

tab_overview, tab_queue, tab_network = st.tabs(
    ["  Overview  ", "  Review queue  ", "  Provider network  "])


# ============================================================ OVERVIEW
with tab_overview:
    st.title("Overview")
    m = A.money_summary(verdicts)

    c1, c2, c3, c4 = st.columns(4)
    c1.metric("Claims scored", f"{m['total_claims']:,}")
    c2.metric("Flagged for review", f"{m['flagged']:,}", f"{m['flag_rate_pct']}%")
    c3.metric("Excess at stake", money(m["excess_at_stake_inr"]))
    c4.metric("Excess vs billed", f"{m['excess_pct_of_billed']}%")

    st.divider()
    left, right = st.columns(2)

    # -- fraud score distribution: does the model separate cleanly? --
    with left:
        st.subheader("Where fraud scores fall")
        st.caption("A good model pushes claims to the ends, not the middle.")
        d = A.score_distribution(verdicts, bins=10)
        colors = [GREEN if i < 2 else (AMBER if i < 7 else RED) for i in range(10)]
        fig = go.Figure(go.Bar(x=d["labels"], y=d["counts"], marker_color=colors))
        fig.update_layout(height=300, margin=dict(l=10, r=10, t=10, b=10),
                          plot_bgcolor="white", paper_bgcolor="white",
                          yaxis_title="claims", xaxis_title="fraud score")
        st.plotly_chart(fig, use_container_width=True)

    # -- action routing: how much needs a human at all? --
    with right:
        st.subheader("How claims are routed")
        st.caption("Most claims auto-approve; only the risky minority reaches a human.")
        mix = A.action_mix(verdicts)["rows"]
        amap = {"AUTO_APPROVE": GREEN, "REVIEW_IF_CAPACITY": "#b7791f",
                "HUMAN_REVIEW": AMBER, "HOLD_AND_ROUTE_TO_SIU": RED}
        fig = go.Figure(go.Bar(
            x=[r["count"] for r in mix],
            y=[r["action"].replace("_", " ").title() for r in mix],
            orientation="h",
            marker_color=[amap.get(r["action"], BLUE) for r in mix]))
        fig.update_layout(height=300, margin=dict(l=10, r=10, t=10, b=10),
                          plot_bgcolor="white", paper_bgcolor="white",
                          xaxis_title="claims")
        st.plotly_chart(fig, use_container_width=True)

    st.divider()
    left2, right2 = st.columns([3, 2])

    # -- pattern breakdown: which problems drive the flags? --
    with left2:
        st.subheader("What is driving the flags")
        st.caption("Count of each rule finding across flagged claims.")
        pb = A.pattern_breakdown(verdicts)["rows"]
        if pb:
            fig = go.Figure(go.Bar(
                x=[r["count"] for r in pb], y=[r["pattern"] for r in pb],
                orientation="h", marker_color=BLUE,
                text=[f"{r['count']}" for r in pb], textposition="auto"))
            fig.update_layout(height=280, margin=dict(l=10, r=10, t=10, b=10),
                              plot_bgcolor="white", paper_bgcolor="white",
                              xaxis_title="findings")
            st.plotly_chart(fig, use_container_width=True)

    # -- top providers: where is the money concentrated? --
    with right2:
        st.subheader("Highest-exposure providers")
        st.caption("Flagged excess by provider.")
        tp = A.top_providers(verdicts, 8)["rows"]
        df = pd.DataFrame([{
            "Provider": r["provider_id"], "Excess ₹": round(r["excess_inr"]),
            "Flag rate": f"{r['flag_rate']*100:.0f}%"} for r in tp])
        st.dataframe(df, use_container_width=True, hide_index=True, height=300)


# ============================================================ QUEUE
with tab_queue:
    st.title("Review queue")
    colf1, colf2, colf3, colf4 = st.columns([2, 2, 2, 2])
    mode = colf1.selectbox("Show", ["needs_review", "all", "decided"], index=0)
    sort_by = colf2.selectbox("Sort by", ["excess", "score", "findings"], index=0)
    min_score = colf3.slider("Min score", 0.0, 1.0, 0.0, 0.05)
    min_excess = colf4.number_input("Min excess ₹", value=0, step=1000)

    q = build_queue(verdicts, decisions, mode=mode, min_score=min_score,
                    min_excess=min_excess, sort_by=sort_by)
    s = queue_summary(verdicts, decisions)
    st.caption(f"{len(q):,} claims in view · {s['outstanding']:,} still outstanding "
               f"· {money(s['excess_at_stake_inr'])} at stake overall")

    if not q:
        st.success("Queue is clear for these filters.")
    else:
        tbl = pd.DataFrame([{
            "Claim": v["claim_id"], "Provider": v["provider_id"],
            "Score": round(float(v["fraud_score"]), 2),
            "Billed ₹": round(float(v["billed_total_inr"])),
            "Excess ₹": round(float(v["estimated_excess_inr"])),
            "Findings": v["n_findings"], "Action": v["recommended_action"],
        } for v in q[:200]])
        st.dataframe(tbl, use_container_width=True, hide_index=True, height=300)

        st.divider()
        choice = st.selectbox("Open claim", [v["claim_id"] for v in q])
        row = next(v for v in q if v["claim_id"] == choice)
        verdict = json.loads(row["verdict_json"])

        L, Rr = st.columns([3, 2])
        with L:
            st.subheader(choice)
            a, b, c = st.columns(3)
            a.metric("Billed", money(row["billed_total_inr"]))
            b.metric("Justified", money(row["justified_total_inr"]))
            c.metric("Excess", money(row["estimated_excess_inr"]))

            st.markdown("**Explanation**")
            st.info(verdict.get("explanation", "—"))

            # SHAP drivers as a horizontal bar — instantly readable vs text
            drivers = verdict.get("evidence", {}).get("shap_top_features", [])
            if drivers:
                st.markdown("**What drove the score**")
                dd = list(reversed(drivers))
                fig = go.Figure(go.Bar(
                    x=[float(d.get("contribution", 0)) for d in dd],
                    y=[d.get("label", d.get("feature", "")) for d in dd],
                    orientation="h",
                    marker_color=[GREEN if float(d.get("contribution", 0)) < 0 else RED
                                  for d in dd]))
                fig.update_layout(height=200, margin=dict(l=10, r=10, t=10, b=10),
                                  plot_bgcolor="white", paper_bgcolor="white",
                                  xaxis_title="impact on score")
                st.plotly_chart(fig, use_container_width=True)

            adj = pd.DataFrame(verdict.get("line_adjudication", []))
            if not adj.empty:
                st.markdown("**Line-by-line adjudication**")
                adj = adj.rename(columns={"line": "Line", "billed": "Billed ₹",
                                          "allowed": "Allowed ₹", "status": "Status",
                                          "reason": "Reason"})
                st.dataframe(adj, use_container_width=True, hide_index=True)

            findings = verdict.get("evidence", {}).get("rules_baseline", [])
            if findings:
                st.markdown(f"**Rule findings ({len(findings)})**")
                for f in findings:
                    sev = f.get("severity", "low")
                    dot = {"high": "🔴", "medium": "🟠", "low": "🟡"}.get(sev, "⚪")
                    st.write(f"{dot} `{f.get('rule')}` line {f.get('line_no')} — "
                             f"{f.get('reason', '')}")

            cites = verdict.get("citations", [])
            if cites:
                st.markdown("**Citations from the discharge summary**")
                for c_ in cites:
                    st.caption(f"[{c_['finding']}] “{c_['span'][:200]}”")

        with Rr:
            st.subheader("Risk signals")
            st.metric("Fraud score", f"{float(row['fraud_score']):.2f}")
            st.progress(min(float(row["fraud_score"]), 1.0))
            st.write(f"**Recommended:** `{row['recommended_action']}`")
            ev = verdict.get("evidence", {})
            if ev.get("supervised", {}).get("ml_score") is not None:
                st.write(f"ML score: {ev['supervised']['ml_score']:.3f}")
            if ev.get("anomaly", {}).get("score") is not None:
                st.write(f"Anomaly score: {ev['anomaly']['score']:.3f}")
            if row.get("ring_risk"):
                st.write(f"Provider ring risk: {float(row['ring_risk']):.2f}")
            if row.get("history_flags"):
                st.write(f"Patient history: {row['history_flags']}")

            st.divider()
            st.subheader("Decision")
            prior = decisions.get(choice)
            if prior:
                st.success(f"Already {prior['adjudicator_decision']} by "
                           f"{prior['decided_by']}")
            note = st.text_area("Note", height=70)
            d1, d2, d3 = st.columns(3)
            if d1.button("Accept", use_container_width=True):
                _save_decision(f"{REF}/decisions", choice, "accepted", reviewer, note)
                st.rerun()
            if d2.button("Reject", use_container_width=True):
                _save_decision(f"{REF}/decisions", choice, "rejected", reviewer, note)
                st.rerun()
            if d3.button("Escalate", use_container_width=True):
                _save_decision(f"{REF}/decisions", choice, "escalated", reviewer, note)
                st.rerun()

            st.divider()
            audit = verdict.get("audit", {})
            refs = audit.get("reference_delta_versions", {})
            st.caption("**Audit trail**")
            st.caption(f"model: {audit.get('llm_model')} · temp {audit.get('temperature')}")
            st.caption(f"explanation: {refs.get('explanation_source', '—')}")
            st.caption(f"numeric guard: {refs.get('numeric_guard_passed', '—')}")


# ============================================================ NETWORK
with tab_network:
    st.title("Provider network")
    st.caption("Hospitals linked by shared patients. A fraud RING shows up as a small, "
               "tightly connected red cluster — a pattern no single claim can reveal.")

    rows, risk = load_corpus_and_risk()
    if not rows:
        st.warning("Corpus not found — run `python rebuild_data.py`.")
    elif not risk:
        st.warning("Provider risk not computed — run `python demos/run_graph.py` "
                   "or `python score_all.py`.")
    else:
        net = A.provider_network_data(rows, risk, min_shared=2, max_nodes=60)
        nodes, edges = net["nodes"], net["edges"]

        # deterministic circular-ish layout via networkx spring positions
        import networkx as nx
        G = nx.Graph()
        for n in nodes:
            G.add_node(n["id"])
        for e in edges:
            G.add_edge(e["a"], e["b"], weight=e["weight"])
        pos = nx.spring_layout(G, seed=42, k=0.6)

        edge_x, edge_y = [], []
        for e in edges:
            x0, y0 = pos[e["a"]]; x1, y1 = pos[e["b"]]
            edge_x += [x0, x1, None]; edge_y += [y0, y1, None]
        edge_trace = go.Scatter(x=edge_x, y=edge_y, mode="lines",
                                line=dict(width=0.6, color="#cbd2d9"),
                                hoverinfo="none")

        nx_, ny_, ncolor, nsize, ntext = [], [], [], [], []
        for n in nodes:
            x, y = pos[n["id"]]
            nx_.append(x); ny_.append(y)
            ncolor.append(RED if n["is_ring"] else BLUE)
            nsize.append(14 + min(n["shared_edges"], 40) * 0.4)
            ntext.append(f"{n['id']}<br>ring risk {n['ring_risk']}"
                         f"<br>community {n['community']}"
                         f"<br>{n['shared_edges']} shared-patient links")
        node_trace = go.Scatter(
            x=nx_, y=ny_, mode="markers+text",
            text=[n["id"] if n["is_ring"] else "" for n in nodes],
            textposition="top center", textfont=dict(size=10, color=RED),
            hovertext=ntext, hoverinfo="text",
            marker=dict(color=ncolor, size=nsize, line=dict(width=1, color="white")))

        fig = go.Figure([edge_trace, node_trace])
        fig.update_layout(height=560, showlegend=False,
                          margin=dict(l=10, r=10, t=10, b=10),
                          plot_bgcolor="white", paper_bgcolor="white",
                          xaxis=dict(visible=False), yaxis=dict(visible=False))
        st.plotly_chart(fig, use_container_width=True)

        ring = sorted([n for n in nodes if n["is_ring"]],
                      key=lambda n: -n["ring_risk"])
        cA, cB = st.columns([2, 3])
        with cA:
            st.metric("Providers shown", len(nodes))
            st.metric("Flagged as ring", len(ring))
        with cB:
            if ring:
                st.markdown("**Ring members (red)**")
                st.dataframe(pd.DataFrame([{
                    "Provider": n["id"], "Ring risk": n["ring_risk"],
                    "Community": n["community"],
                    "Shared links": n["shared_edges"]} for n in ring]),
                    use_container_width=True, hide_index=True)
            else:
                st.info("No provider crossed the ring-risk threshold in this data.")
