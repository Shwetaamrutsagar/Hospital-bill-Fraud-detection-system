"""Dashboard analytics — the numbers behind the charts, kept out of the UI file.

Every function here answers a specific question a reviewer asks. If a chart cannot be
tied to a question, it does not belong on the dashboard and it is not computed here.

Separating this from dashboard.py means the analytics can be tested (they are, in
tests/test_dashboard.py) rather than hidden inside Streamlit layout code.
"""
from collections import defaultdict


def score_distribution(verdicts: list[dict], bins: int = 10) -> dict:
    """Q: does the model separate honest from suspicious, or smear everything together?
    Returns histogram counts of fraud_score in [0,1]."""
    edges = [i / bins for i in range(bins + 1)]
    counts = [0] * bins
    for v in verdicts:
        s = min(max(float(v.get("fraud_score", 0)), 0.0), 0.999999)
        counts[int(s * bins)] += 1
    labels = [f"{edges[i]:.1f}-{edges[i+1]:.1f}" for i in range(bins)]
    return {"labels": labels, "counts": counts}


def pattern_breakdown(verdicts: list[dict]) -> dict:
    """Q: which kinds of problem drive the flags, and where is the money?
    Aggregates rule findings across all flagged claims."""
    money = defaultdict(float)
    count = defaultdict(int)
    labels = {
        "R1_overbilling": "Overbilling",
        "R2_dx_procedure_fit": "Diagnosis mismatch",
        "R3_stay_logic": "Stay logic",
        "R4_cost_outlier": "Cost outlier",
    }
    for v in verdicts:
        if v.get("recommended_action") == "AUTO_APPROVE":
            continue
        import json
        try:
            findings = json.loads(v.get("verdict_json", "{}")) \
                .get("evidence", {}).get("rules_baseline", [])
        except (json.JSONDecodeError, TypeError):
            findings = []
        seen = set()
        for f in findings:
            rule = f.get("rule", "other")
            count[rule] += 1
            money[rule] += float(f.get("excess_inr", 0) or 0)
            seen.add(rule)
    rows = []
    for rule in labels:
        if count[rule]:
            rows.append({"pattern": labels[rule], "count": count[rule],
                         "excess_inr": round(money[rule], 2)})
    return {"rows": sorted(rows, key=lambda r: -r["count"])}


def top_providers(verdicts: list[dict], n: int = 10) -> dict:
    """Q: which providers concentrate the most flagged money?"""
    money = defaultdict(float)
    flagged = defaultdict(int)
    total = defaultdict(int)
    for v in verdicts:
        p = v.get("provider_id", "?")
        total[p] += 1
        if v.get("recommended_action") != "AUTO_APPROVE":
            money[p] += float(v.get("estimated_excess_inr", 0) or 0)
            flagged[p] += 1
    rows = [{"provider_id": p, "excess_inr": round(money[p], 2),
             "flagged": flagged[p], "total": total[p],
             "flag_rate": round(flagged[p] / total[p], 3) if total[p] else 0.0}
            for p in money]
    rows.sort(key=lambda r: -r["excess_inr"])
    return {"rows": rows[:n]}


def money_summary(verdicts: list[dict]) -> dict:
    """Headline figures for the top of the overview."""
    flagged = [v for v in verdicts if v.get("recommended_action") != "AUTO_APPROVE"]
    billed = sum(float(v.get("billed_total_inr", 0) or 0) for v in verdicts)
    excess = sum(float(v.get("estimated_excess_inr", 0) or 0) for v in flagged)
    return {
        "total_claims": len(verdicts),
        "flagged": len(flagged),
        "flag_rate_pct": round(len(flagged) / len(verdicts) * 100, 1) if verdicts else 0.0,
        "total_billed_inr": round(billed, 2),
        "excess_at_stake_inr": round(excess, 2),
        "excess_pct_of_billed": round(excess / billed * 100, 2) if billed else 0.0,
    }


def action_mix(verdicts: list[dict]) -> dict:
    """Q: how does the system route claims — how many need a human at all?"""
    mix = defaultdict(int)
    for v in verdicts:
        mix[v.get("recommended_action", "UNKNOWN")] += 1
    order = ["AUTO_APPROVE", "REVIEW_IF_CAPACITY", "HUMAN_REVIEW", "HOLD_AND_ROUTE_TO_SIU"]
    return {"rows": [{"action": a, "count": mix[a]} for a in order if mix[a]]}


def provider_network_data(rows: list[dict], risk_by_provider: dict,
                          min_shared: int = 2, max_nodes: int = 60,
                          ring_threshold: float = 0.7, edge_min_weight: int = 4) -> dict:
    """Nodes and edges for the shared-patient network plot.

    Q the graph answers: are any providers suspiciously entangled — a ring that no
    single claim reveals? Ring members are marked so the plot can colour them.

    ring_threshold = 0.7 (not 0.5): the injected ring scores ~0.96 with concentration
    ~11, while ordinary tight-ish clusters sit near 0.54 with concentration ~1.3. A
    0.5 cutoff catches those borderline clusters as false positives; 0.7 sits inside
    the large natural gap and isolates the genuine ring.

    edge_min_weight thins the plot: showing every 2-patient link is an unreadable
    hairball. Only links of >= edge_min_weight shared patients are drawn, which keeps
    the structure legible without changing who is flagged.
    """
    from collections import defaultdict as dd
    patients = dd(set)
    for r in rows:
        patients[r["patient_hash"]].add(r["provider_id"])

    weight = dd(int)
    for _, provs in patients.items():
        provs = sorted(provs)
        for i in range(len(provs)):
            for j in range(i + 1, len(provs)):
                weight[(provs[i], provs[j])] += 1

    edges = [{"a": a, "b": b, "weight": w}
             for (a, b), w in weight.items() if w >= max(min_shared, edge_min_weight)]

    # keep the busiest nodes so the plot stays legible
    deg = dd(int)
    for e in edges:
        deg[e["a"]] += e["weight"]
        deg[e["b"]] += e["weight"]
    keep = {p for p, _ in sorted(deg.items(), key=lambda kv: -kv[1])[:max_nodes]}
    edges = [e for e in edges if e["a"] in keep and e["b"] in keep]

    nodes = []
    for p in keep:
        r = risk_by_provider.get(p, {})
        rr = float(r.get("ring_risk", 0.0))
        nodes.append({
            "id": p,
            "ring_risk": round(rr, 3),
            "community": str(r.get("community_id", "-")),
            "shared_edges": int(r.get("shared_patient_edges", deg[p])),
            "is_ring": rr >= ring_threshold,
        })
    return {"nodes": nodes, "edges": edges}
