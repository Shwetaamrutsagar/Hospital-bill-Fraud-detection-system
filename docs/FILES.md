# FILES — what every file does

One line per file. Grouped by folder. Read this whenever you're unsure where something
lives.

---

## The pipeline in run order
```
rebuild_data.py      generate + clean + mine + build features   (rebuilds all data)
run_spark_batch.py   the same mining, on real Spark (Docker/Azure)
score_all.py         score every claim -> verdicts table
app/dashboard.py     the reviewer UI (streamlit run app/dashboard.py)
run_streaming.py     the live path
```

---

## `data_quality/` — the front door
| File | What it does |
|---|---|
| `schema_validator.py` | The canonical 27-field claim-line contract (Pydantic + pandera). The one schema imported everywhere. |
| `ingestion_gate.py` | Turns a messy raw bill into a clean canonical row: rename, de-identify, translate codes, validate, quarantine. |
| `code_translation.py` | Loads the crosswalk tables and does SNOMED→ICD-10, CPT→HBP, and HBP→rate lookups. |
| `mappings/*.csv, *.yaml` | The crosswalk data and each hospital's column mapping (data, not code). |

## `batch/` — population-scale jobs
| File | What it does |
|---|---|
| `mine_baselines.py` | Learns "normal": diagnosis-procedure norms + cost percentiles. Pure Python. |
| `patient_history.py` | Cross-visit signals per patient (repeat tests, rapid readmission, shuttling). No lookahead. |
| `provider_graph.py` | Builds the shared-patient graph, runs PageRank + communities, scores ring risk. |
| `spark_jobs.py` | Real PySpark versions of the above, proven identical to the Python ones. |

## `evidence/` — deterministic fraud checks (per claim)
| File | What it does |
|---|---|
| `rules_baseline.py` | The four rules: overbilling, diagnosis fit, stay logic, cost outlier. Rupee-exact. |
| `cost_model.py` | Fair-price-band check — catches inflated bills that stay under the cap. |

## `ml/` — the learned layer
| File | What it does |
|---|---|
| `features.py` | Packs a claim's evidence into the frozen 21-number feature vector. Also `build_all_features`. |
| `train.py` | Trains the LightGBM fraud model; reports PR-AUC and a rules-only baseline. |
| `explain.py` | SHAP explanations — turns a score into plain-language drivers. |
| `anomaly.py` | Isolation Forest on claim *shape* — catches fraud with no rule. |

## `agents/` — the AI layer
| File | What it does |
|---|---|
| `schemas.py` | The Verdict, EvidenceBundle, Citation, Audit contracts (the system's output shape). |
| `llm_client.py` | Talks to Ollama / cloud / offline template. Caches by prompt. Temperature 0. |
| `reader.py` | Extracts facts + verbatim citations from a discharge summary (untrusted input). |
| `reasoner.py` | Assembles the verdict: money first (code), then LLM narration. Also `make_verdict` stub. |
| `numeric_guard.py` | Rejects any LLM text containing a number not in the evidence. The safety net. |

## `serving/` — schema + reads
| File | What it does |
|---|---|
| `schema.py` | The 9 Delta table schemas + the single-writer registry. |

## `streaming/` — the live path
| File | What it does |
|---|---|
| `windows.py` | Tumbling-window counters with watermarks + idempotence. Pure, testable. |
| `producer.py` | Sends claims to Redpanda/Kafka, or replays the corpus (file mode). |
| `stream_job.py` | Consumes + scores using the SAME logic as batch; `reconcile()` proves they agree. |

## `app/` — the dashboard
| File | What it does |
|---|---|
| `dashboard.py` | The Streamlit reviewer UI (layout only). |
| `review_logic.py` | Queue building, filtering, decision recording — the testable logic behind the UI. |

## `config/` — settings + infra
| File | What it does |
|---|---|
| `config.yaml` | Every path, threshold, and switch (storage backend, streaming source, LLM). |
| `spark_config.py` | Loads config; builds a Delta-enabled SparkSession. |
| `storage.py` | Resolves table paths for local / azurite / adls — the one-switch cloud portability. |

## `eval/` — data generation + benchmarks
| File | What it does |
|---|---|
| `generate_realistic.py` | The main generator: rare labelled fraud, patient pool, a colluding ring. |
| `generate_scale.py` | Chunked multi-million-row generator for load testing (low memory). |
| `scale_benchmark.py` | pandas vs Spark benchmark; finds where in-memory processing breaks. |

## Top-level runners
| File | What it does |
|---|---|
| `rebuild_data.py` | **Main pipeline:** regenerate corpus, labels, baselines, features. Run this first. |
| `run_spark_batch.py` | Runs the batch layer on real Spark (Docker / Databricks). |
| `score_all.py` | Scores every claim into the verdicts table for the dashboard. |
| `demos/run_rules.py` | Demo: the rules engine on real + crafted claims. |
| `demos/run_graph.py` | Demo: the provider ring graph + ring-detection evaluation. |
| `demos/run_anomaly.py` | Demo: anomaly detection + the unbundling held-out test. |
| `demos/run_history.py` | Demo: patient history + cross-visit held-out test. |
| `demos/run_ml.py` | Demo: train the model + explain a prediction. |
| `demos/run_agents.py` | Demo: full verdict for one claim (Reader + Reasoner + guard). |
| `demos/run_streaming.py` | Demo: the live path + batch reconciliation. |

## `tests/` — one file per component
Each `test_*.py` mirrors the component of the same name. 133 tests total. The ones that
matter most: `test_contracts` (schemas agree), `test_agents` (numeric guard + injection),
`test_streaming` (idempotence + reconciliation), `test_spark_jobs` (Spark == Python).

## Docs
| File | What it does |
|---|---|
| `README.md` | Status, results, honest limitations, how to run. |
| `DATA_FLOW.md` | Plain-words walkthrough of one claim's journey. |
| `DATA_FLOW_DETAILED.md` | Field-level before/after transformations at each stage. |
| `INFRASTRUCTURE.md` | Docker + Azure runbook. |
| `PROGRESS.md` | What's done / remaining. |
| `architecture.excalidraw` | The architecture diagram. |

---

## The mental model (if you remember nothing else)
```
raw bill
  -> data_quality/     (clean + standardise + de-identify)
  -> batch/            (learn what normal looks like)
  -> evidence/ + ml/   (judge this claim)
  -> agents/           (decide, then explain — guarded)
  -> app/              (a human reviews)
  ... streaming/ does all the judging live, with the same code
```
