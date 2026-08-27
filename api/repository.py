"""Data access. All Delta reads/writes live here, plus the transform that maps a
raw `verdicts` row onto the shape the React app expects.

Reuses the project's tested logic:
  - app.review_logic  : build_queue, queue_summary, save_decision, load_decisions
  - app.analytics     : the overview numbers + provider network
so the API and the Streamlit dashboard can never disagree.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

# make the repo root importable (app.*, config.*) regardless of CWD
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from deltalake import DeltaTable  # noqa: E402

from app import analytics as A  # noqa: E402
from app import review_logic as RL  # noqa: E402
from api.settings import settings  # noqa: E402


# --------------------------------------------------------------------------- #
# raw loads (verdicts cached in-memory; decisions read fresh — they change)
# --------------------------------------------------------------------------- #
_cache: dict = {"verdicts": None, "ts": 0}


def _read(path: str) -> list[dict]:
    try:
        return DeltaTable(path).to_pyarrow_table().to_pylist()
    except Exception:
        return []


def load_verdicts(force: bool = False) -> list[dict]:
    if force or _cache["verdicts"] is None:
        _cache["verdicts"] = _read(settings()["paths"]["verdicts"])
        _cache["ts"] = time.time()
    return _cache["verdicts"]


def invalidate_verdicts() -> None:
    _cache["verdicts"] = None


def load_decisions() -> dict:
    return RL.load_decisions(settings()["paths"]["decisions"])


def save_decision(claim_id: str, decision: str, reviewer: str, note: str = "") -> dict:
    # RL.save_decision validates the decision value and writes the decisions table
    return RL.save_decision(settings()["paths"]["decisions"], claim_id, decision, reviewer, note)


# --------------------------------------------------------------------------- #
# transform: raw `verdicts` row -> frontend shape
# --------------------------------------------------------------------------- #
def _parse(v: dict) -> dict:
    raw = v.get("verdict_json")
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {}
    return {}


def _num(x, d=0.0):
    try:
        return float(x)
    except (TypeError, ValueError):
        return float(d)


def to_row(v: dict, decision: dict | None = None) -> dict:
    """Light shape for the queue table (no need to ship the whole evidence blob)."""
    vj = _parse(v)
    findings = (vj.get("evidence", {}) or {}).get("rules_baseline", []) or []
    return {
        "claim_id": v.get("claim_id"),
        "provider_id": v.get("provider_id"),
        "fraud_score": _num(v.get("fraud_score")),
        "billed_total_inr": _num(v.get("billed_total_inr")),
        "estimated_excess_inr": _num(v.get("estimated_excess_inr")),
        "recommended_action": v.get("recommended_action", "HUMAN_REVIEW"),
        "n_findings": int(v.get("n_findings", len(findings)) or 0),
        "n_high_severity": sum(1 for f in findings if f.get("severity") == "high"),
        "decision": _clean_decision(decision),
    }


def to_detail(v: dict, decision: dict | None = None) -> dict:
    """Full shape for the claim detail drawer."""
    vj = _parse(v)
    ev = vj.get("evidence", {}) or {}
    findings = ev.get("rules_baseline", []) or []
    # real line_adjudication has line/billed/allowed/status/reason (no code/desc);
    # add code/desc so the existing frontend table renders unchanged.
    lines = [{
        "line": l.get("line"),
        "code": l.get("code", ""),
        "desc": l.get("desc") or l.get("reason", ""),
        "billed": _num(l.get("billed")),
        "allowed": _num(l.get("allowed")),
        "status": l.get("status", "ALLOWED"),
        "reason": l.get("reason", ""),
    } for l in (vj.get("line_adjudication", []) or [])]

    hist = v.get("history_flags")
    if isinstance(hist, str):
        hist = [h for h in (x.strip() for x in hist.split(",")) if h]

    return {
        "claim_id": v.get("claim_id"),
        "provider_id": v.get("provider_id"),
        "patient_hash": v.get("patient_hash", "—"),
        "diagnosis": v.get("diagnosis", ""),
        "verdict": v.get("verdict", vj.get("verdict", "")),
        "fraud_score": _num(v.get("fraud_score")),
        "billed_total_inr": _num(v.get("billed_total_inr")),
        "justified_total_inr": _num(v.get("justified_total_inr")),
        "estimated_excess_inr": _num(v.get("estimated_excess_inr")),
        "recommended_action": v.get("recommended_action", "HUMAN_REVIEW"),
        "n_findings": int(v.get("n_findings", len(findings)) or 0),
        "n_high_severity": sum(1 for f in findings if f.get("severity") == "high"),
        "ring_risk": _num(v.get("ring_risk", (ev.get("provider_context", {}) or {}).get("ring_risk"))),
        "history_flags": hist or [],
        "admitted_ts": v.get("admitted_ts", "—"),
        # verdict_json is returned as an OBJECT (parsed) with lines normalised
        "verdict_json": {**vj, "line_adjudication": lines},
        "decision": _clean_decision(decision),
    }


def _clean_decision(d: dict | None) -> dict | None:
    if not d:
        return None
    return {
        "decision": d.get("adjudicator_decision") or d.get("decision"),
        "by": d.get("decided_by"),
        "ts": d.get("decided_ts"),
        "note": d.get("note", ""),
    }


# --------------------------------------------------------------------------- #
# overview / queue / network / models
# --------------------------------------------------------------------------- #
def _ring_set(verdicts: list[dict], threshold: float = 0.7) -> set:
    best = {}
    for v in verdicts:
        p = v.get("provider_id")
        best[p] = max(best.get(p, 0.0), _num(v.get("ring_risk")))
    return {p for p, rr in best.items() if rr >= threshold}


def overview() -> dict:
    V = load_verdicts()
    m = A.money_summary(V)
    dist = A.score_distribution(V, bins=10)
    ring = _ring_set(V)
    tp = A.top_providers(V, 10)["rows"]
    return {
        "summary": {
            "total": m["total_claims"],
            "providers": len({v.get("provider_id") for v in V}),
            "flagged": m["flagged"],
            "flagPct": m["flag_rate_pct"],
            "billed": m["total_billed_inr"],
            "excess": m["excess_at_stake_inr"],
            "excessPct": m["excess_pct_of_billed"],
        },
        "scoreDist": {"counts": dist["counts"], "labels": dist["labels"]},
        "routing": A.action_mix(V)["rows"],
        "patterns": [{"pattern": r["pattern"], "count": r["count"], "excess": r["excess_inr"]}
                     for r in A.pattern_breakdown(V)["rows"]],
        "topProviders": [{"provider_id": r["provider_id"], "excess": r["excess_inr"],
                          "flag_rate": r["flag_rate"], "is_ring": r["provider_id"] in ring}
                         for r in tp],
    }


def queue(mode="needs_review", sort="excess", minScore=0.0, minExcess=0.0, provider="") -> dict:
    V = load_verdicts()
    decisions = load_decisions()
    rows = RL.build_queue(V, decisions, mode=mode, min_score=float(minScore),
                          min_excess=float(minExcess), sort_by=sort)
    if provider:
        rows = [r for r in rows if r.get("provider_id") == provider.upper()]
    s = RL.queue_summary(V, decisions)
    return {
        "rows": [to_row(v, decisions.get(v["claim_id"])) for v in rows[:200]],
        "summary": {"inView": len(rows), "outstanding": s["outstanding"], "stake": s["excess_at_stake_inr"]},
    }


def claim(claim_id: str) -> dict | None:
    V = load_verdicts()
    v = next((x for x in V if x.get("claim_id") == claim_id), None)
    if not v:
        return None
    return to_detail(v, load_decisions().get(claim_id))


def _risk_by_provider(verdicts: list[dict]) -> dict:
    """Build the risk dict provider_network_data needs, from the verdicts themselves
    (ring_risk column + provider_context in verdict_json). Falls back to a
    provider_risk table if one exists."""
    risk: dict = {}
    for r in _read(settings()["paths"]["provider_risk"]):
        risk[r["provider_id"]] = dict(r)
    for v in verdicts:
        p = v.get("provider_id")
        pc = (_parse(v).get("evidence", {}) or {}).get("provider_context", {}) or {}
        cur = risk.setdefault(p, {"provider_id": p})
        cur["ring_risk"] = max(_num(cur.get("ring_risk")), _num(v.get("ring_risk")))
        cur.setdefault("community_id", pc.get("community_id", "-"))
        cur.setdefault("shared_patient_edges", pc.get("shared_patient_edges", 0))
    return risk


def network() -> dict:
    V = load_verdicts()
    corpus = _read(settings()["paths"]["corpus"]) or V  # both carry patient_hash + provider_id
    risk = _risk_by_provider(V)
    net = A.provider_network_data(corpus, risk, min_shared=2, max_nodes=60)
    providers = [{
        "provider_id": n["id"],
        "tier": risk.get(n["id"], {}).get("tier", "—"),
        "city": risk.get(n["id"], {}).get("city", "—"),
        "ring_risk": n["ring_risk"],
        "community_id": n["community"],
        "shared_patient_edges": n["shared_edges"],
        "is_ring": n["is_ring"],
    } for n in net["nodes"]]
    return {"providers": providers, "edges": net["edges"]}


def models() -> dict:
    base = Path(settings()["eval_results"])

    def load(name):
        p = base / name
        return json.loads(p.read_text()) if p.exists() else {}

    return {"model_comparison": load("model_comparison.json"),
            "scale_benchmark": load("scale_benchmark.json")}
