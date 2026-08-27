# MediGuard — Detailed Data Flow with Transformations

This traces the **exact shape of the data** at every stage: what goes in, what comes
out, and what changed. Field names match the code.

Legend:  `+` added   `~` transformed   `−` removed   `✓` validated

---

## STAGE 0 — Raw input (as a hospital sends it)

Source: a hospital export in its own format. Not canonical, not private, foreign codes.

```
{
  "BILL_NO":    "CLM-2026-001648",
  "LN":         1,
  "PT_NAME":    "Priya Nair",          # personal data present
  "PT_UID":     "UID48213",            # raw patient id
  "HOSP_ID":    "H03",
  "ST":         "MH",
  "ADMIT":      "2026-07-10",
  "DISCH":      "2026-07-12",
  "SVC_DT":     "2026-07-11",
  "DX_SNOMED":  "13645005",            # SNOMED (foreign) diagnosis
  "PROC_CPT":   "99291",               # CPT (foreign) procedure
  "ITEM_DESC":  "ICU care",
  "DEPT":       "General Medicine",
  "QTY":        11,
  "RATE_INR":   4500,
  "AMOUNT_INR": 148029
}
```

---

## STAGE 1 — Ingestion gate  →  canonical claim line

**Code:** `data_quality/ingestion_gate.py`, `data_quality/code_translation.py`
**Mapping:** `data_quality/mappings/source_hospital_a.yaml`

### Transformations applied

| change | field | before → after |
|---|---|---|
| `~` rename | `BILL_NO` → `claim_id` | `CLM-2026-001648` |
| `−` drop | `PT_NAME` | `"Priya Nair"` → **removed entirely** |
| `~` hash | `PT_UID` → `patient_hash` | `UID48213` → `h16b495476821` |
| `+` derive | `los_days` | (DISCH − ADMIT) = `2` |
| `+` derive | `claim_year`, `claim_month` | `2026`, `7` |
| `~` translate | `DX_SNOMED` → `icd10_primary` | `13645005` → `J44` |
| `+` keep | `snomed_src` | `13645005` (provenance) |
| `~` translate | `PROC_CPT` → `hbp_code` | `99291` → `HBP-ICU-002` |
| `+` keep | `cpt_code` | `99291` (provenance) |
| `+` lookup | `hbp_package_rate_inr` | `4500` (official PM-JAY rate) |
| `+` stamp | `source_system`, `ingest_ts` | `hospital_a`, now |
| `✓` validate | dates, quantity ≥ 0, month 1–12 | passes |

### Output — canonical claim line (27 fields)

```
{
  "claim_id": "CLM-2026-001648", "line_no": 1,
  "patient_hash": "h16b495476821",          # ← was a name + raw id
  "provider_id": "H03", "provider_state": "MH",
  "admission_date": "2026-07-10", "discharge_date": "2026-07-12",
  "service_date": "2026-07-11", "los_days": 2,   # ← derived
  "icd10_primary": "J44",                   # ← was SNOMED 13645005
  "snomed_src": "13645005",                 # ← kept for audit
  "cpt_code": "99291", "hbp_code": "HBP-ICU-002",   # ← was CPT 99291
  "hbp_desc": "Critical care ICU/day",
  "line_desc": "ICU care", "department": "General Medicine",
  "quantity": 11.0, "unit_price_inr": 4500.0, "billed_inr": 148029.0,
  "hbp_package_rate_inr": 4500.0,           # ← the official rate, looked up
  "source_system": "hospital_a", "ingest_ts": "...", "quality_flags": "",
  "claim_year": 2026, "claim_month": 7
}
```

**Bad rows never reach here** — they go to a quarantine list with a reason
(`bad_or_missing_date`, `schema_fail`, ...). Written to the **corpus** Delta table.

---

## STAGE 2 — Batch mining  →  reference tables

**Code:** `batch/mine_baselines.py` (local) / `batch/spark_jobs.py` (Spark)

Reads the **whole corpus** and produces population knowledge. No single claim changes;
these are aggregates.

### 2a. diag_procedure_norms  (which treatments fit which diagnoses)
```
input : every (icd10_primary, hbp_code) pair across all claims
output: { icd10_primary, hbp_code, cooccurrence, support_n, support_band }
row   : { "J44", "HBP-ICU-002", 0.34, 812, "high" }   # ICU common with COPD
```

### 2b. procedure_cost_pctiles  (what things normally cost)
```
input : billed_inr grouped by (hbp_code, provider_state)
output: { hbp_code, provider_state, hospital_tier, p25_inr, p50_inr, p95_inr, n }
row   : { "HBP-ICU-002", "MH", "ALL", 8500, 13880, 33871, 240 }
```

### 2c. patient_history  (cross-visit context, no lookahead)
**Code:** `batch/patient_history.py`
```
input : all claims for one patient, ordered by admission date
output: per (patient, claim): prior_claims, days_since_last_discharge,
        distinct_providers_recent, repeat_costly_count, history_flags, history_risk
```

### 2d. provider_risk  (fraud-ring graph)
**Code:** `batch/provider_graph.py`
```
input : shared-patient links between providers
output: per provider: pagerank, community_id, community_size,
        internal_ratio, concentration, ring_risk
row   : { "H03", ring_risk: 0.96, community_size: 3, ... }   # a ring member
```

---

## STAGE 3 — Evidence computation  (per claim)

Our claim is now examined. Each computer **adds findings**; the claim line itself is
unchanged.

### 3a. Rules engine → findings + total excess
**Code:** `evidence/rules_baseline.py`
```
R1 overbilling : billed 148,029 vs allowed (4500 × 11) = 49,500 → excess 98,529  [high]
R3 stay logic  : 11 ICU days billed but length of stay is 2 days                  [high]
R4 cost outlier: 148,029 above population p95 (33,871 × 1.15)                      [medium]
→ { findings: [R1, R3, R4], total_excess_inr: 98,529, rule_hits: 3 }
```

### 3b. Cost model → band position
**Code:** `evidence/cost_model.py`
```
→ { band_status: "far_above_fair_range", pct_over_median: 966, severity: "high" }
```

### 3c. Feature vector  (evidence → 21 numbers for ML)
**Code:** `ml/features.py`
```
[ n_lines, los_days, total_billed_inr, ...,
  r1_overbilling_count=1, r3_stay_logic_count=1, n_findings=3, n_high_severity=2,
  total_excess_inr=98529, excess_ratio=0.50, ...,
  worst_cost_severity=3, ... ]     # fixed order, frozen contract
```

### 3d. ML score + SHAP
**Code:** `ml/train.py`, `ml/explain.py`
```
→ ml_score: 0.94
→ drivers: [ {label:"total rule findings", contribution:+0.31},
             {label:"share of bill that is excess", contribution:+0.22}, ... ]
```

### 3e. Anomaly score  (independent of rules)
**Code:** `ml/anomaly.py`
```
→ anomaly_score: 0.61   (from claim SHAPE, not rule outputs)
```

---

## STAGE 4 — Verdict assembly

**Code:** `agents/reasoner.py`  — order is fixed and enforced.

```
STEP 1  money, by code:
        line 1: billed 148,029, allowed 49,500 → REDUCED
        claim : billed 195,941, justified 69,500, excess 126,441

STEP 2  blend scores (deterministic):
        0.55·ml(0.94) + 0.15·history + 0.15·ring(0.96) + 0.15·anomaly(0.61) → 0.70

STEP 3  action by threshold: 0.70 → HUMAN_REVIEW

STEP 4  Reader extracts from discharge note (agents/reader.py):
        { icu_days_documented: 2, procedures: ["ICU care"], evidence_spans: [...] }

STEP 5  Reasoner asks the LLM for prose using ONLY the figures above

STEP 6  numeric_guard checks the LLM text (agents/numeric_guard.py):
        every number in the text must exist in the evidence,
        else the text is REJECTED and a template is used
```

### Output — the Verdict (contract frozen in Step 1)
```
{
  "claim_id": "CLM-2026-001648",
  "verdict": "FLAG_FOR_AUDIT",
  "fraud_score": 0.70,
  "billed_total_inr": 195941, "justified_total_inr": 69500,
  "estimated_excess_inr": 126441,
  "recommended_action": "HUMAN_REVIEW",
  "line_adjudication": [ { line:1, billed:148029, allowed:49500, status:"REDUCED" } ],
  "explanation": "...",              # LLM or template, guard-verified
  "citations": [ {finding, source:"discharge_summary", span:"..."} ],
  "audit": { llm_model, temperature:0, numeric_guard_passed:true,
             explanation_source:"ollama"|"offline", ... }
}
```

Written to the **verdicts** table.

---

## STAGE 5 — Human review

**Code:** `score_all.py`, `app/dashboard.py`

```
verdicts table  →  dashboard queue (sorted by excess)  →  reviewer opens claim
                →  Accept / Reject / Escalate
                →  writes to a SEPARATE decisions table
```

`verdicts` owner = `score_all.py` · `decisions` owner = dashboard. Neither overwrites
the other.

---

## LIVE PATH (parallel to stages 3–4)

**Code:** `streaming/*`

```
claim arrives  →  streaming/producer.py  →  Redpanda / Kafka topic "claims"
              →  streaming/stream_job.py  (SAME evaluate_claim / build_verdict)
              →  windowed counters per (provider, window)
              →  spike alerts   (e.g. H03 flagged live)
reconcile(): stream verdict == batch verdict, checked for every claim (100%)
```

---

## Single-writer map (why data never corrupts)

| Table | Written by | Read by |
|---|---|---|
| corpus | ingestion gate → build_corpus | everything |
| diag_procedure_norms | mine_baselines | rules engine |
| procedure_cost_pctiles | mine_baselines | rules + cost model |
| patient_history | patient_history job | reasoner |
| provider_risk | provider_graph job | reasoner |
| streaming_counters | stream_job | dashboard |
| verdicts | score_all | dashboard |
| decisions | dashboard | reporting |
| quality_report | ingestion gate | monitoring |

---

## The transformation summary

| stage | input | output | key change |
|---|---|---|---|
| 1 ingest | messy foreign bill | 27-field canonical row | private + Indian-standard |
| 2 mine | whole corpus | reference tables | learns "normal" |
| 3 evidence | one claim + references | findings + scores | numbers computed |
| 4 verdict | findings + scores | Verdict object | decision made, then narrated |
| 5 review | verdicts | decision | human accountability |
| live | arriving claim | same verdict + alert | real-time, same logic |
