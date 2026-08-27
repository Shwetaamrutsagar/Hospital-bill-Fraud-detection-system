"""Generate claim corpora at deployment scale.

WHY THIS EXISTS
PM-JAY operates nationally at a scale of tens of millions of hospital admissions, each
producing several claim lines. A fraud pipeline intended for it has to be shown to
survive that volume. This generator produces a representative corpus at a chosen size
so the pipeline can be load-tested against the real deployment target.

IMPORTANT AND HONEST: this validates ENGINEERING, not detection quality. More synthetic
rows do not make the fraud more realistic. The accuracy caveats in the README still
stand unchanged — this measures whether the pipeline holds up, nothing more.

MEMORY DISCIPLINE
The generator never holds the full corpus in memory. Rows are produced in chunks and
appended to a Parquet file as row groups, so generating 50 million rows uses roughly
the memory of one chunk. A generator that itself needed 30GB to create a 30GB dataset
would be self-defeating.
"""
import argparse
import random
import time
from datetime import date, timedelta
from pathlib import Path

import pyarrow as pa
import pyarrow.parquet as pq

STATES = ["MH", "KA", "TN", "UP", "GJ", "RJ", "WB", "KL", "MP", "PB"]
PROCS = [
    ("HBP-BED-001", "General ward per day", 2000.0),
    ("HBP-ICU-002", "Critical care ICU/day", 4500.0),
    ("HBP-LAB-014", "Complete Blood Count", 180.0),
    ("HBP-MED-030", "IV fluid therapy", 280.0),
    ("HBP-CON-005", "Physician consult", 900.0),
]
DIAGS = ["A09", "E11", "J44", "I21", "J18", "I10", "N18", "K35"]

SCHEMA = pa.schema([
    ("claim_id", pa.string()), ("line_no", pa.int32()),
    ("patient_hash", pa.string()), ("provider_id", pa.string()),
    ("provider_state", pa.string()),
    ("admission_date", pa.date32()), ("discharge_date", pa.date32()),
    ("service_date", pa.date32()), ("los_days", pa.int32()),
    ("icd10_primary", pa.string()), ("hbp_code", pa.string()),
    ("hbp_desc", pa.string()), ("line_desc", pa.string()),
    ("quantity", pa.float64()), ("unit_price_inr", pa.float64()),
    ("billed_inr", pa.float64()), ("hbp_package_rate_inr", pa.float64()),
    ("source_system", pa.string()), ("quality_flags", pa.string()),
    ("claim_year", pa.int32()), ("claim_month", pa.int32()),
])


def _chunk(rng, start_claim, n_claims, n_patients, n_providers):
    """Build one chunk of claim lines as columnar arrays."""
    cols = {name: [] for name in SCHEMA.names}

    for c in range(start_claim, start_claim + n_claims):
        cid = f"CLM-{c:09d}"
        # Patient reuse matters: without recurring patients there are no shared-patient
        # links and the self-join has nothing to do, which would make the benchmark
        # measure the wrong thing.
        pat = f"h{rng.randrange(n_patients):09d}"
        prov = f"H{rng.randrange(n_providers):05d}"
        state = STATES[rng.randrange(len(STATES))]
        month = rng.randint(1, 12)
        adm = date(2026, month, rng.randint(1, 28))
        los = rng.randint(1, 8)
        dis = adm + timedelta(days=los)
        dx = DIAGS[rng.randrange(len(DIAGS))]
        n_lines = rng.randint(2, 5)

        for ln in range(1, n_lines + 1):
            code, desc, rate = PROCS[rng.randrange(len(PROCS))]
            qty = float(los if code in ("HBP-BED-001", "HBP-ICU-002")
                        else rng.randint(1, 3))
            billed = round(rate * qty * rng.uniform(0.97, 1.15), 2)

            cols["claim_id"].append(cid)
            cols["line_no"].append(ln)
            cols["patient_hash"].append(pat)
            cols["provider_id"].append(prov)
            cols["provider_state"].append(state)
            cols["admission_date"].append(adm)
            cols["discharge_date"].append(dis)
            cols["service_date"].append(adm + timedelta(days=rng.randint(0, los)))
            cols["los_days"].append(los)
            cols["icd10_primary"].append(dx)
            cols["hbp_code"].append(code)
            cols["hbp_desc"].append(desc)
            cols["line_desc"].append(desc)
            cols["quantity"].append(qty)
            cols["unit_price_inr"].append(rate)
            cols["billed_inr"].append(billed)
            cols["hbp_package_rate_inr"].append(rate)
            cols["source_system"].append("scale_gen")
            cols["quality_flags"].append("")
            cols["claim_year"].append(2026)
            cols["claim_month"].append(month)

    return pa.Table.from_pydict(cols, schema=SCHEMA)


def generate(target_lines: int, out_path: str, seed: int = 7,
             claims_per_chunk: int = 50_000, verbose: bool = True) -> dict:
    """Write ~target_lines claim lines to a Parquet file, chunk by chunk."""
    rng = random.Random(seed)
    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.exists():
        out.unlink()

    # scale the entity pools with the corpus so the data stays realistically shaped
    est_claims = max(target_lines // 3, 1)
    n_patients = max(est_claims // 3, 100)
    n_providers = max(min(est_claims // 500, 20_000), 40)

    writer = pq.ParquetWriter(out, SCHEMA, compression="snappy")
    written, claim_no, t0 = 0, 0, time.time()
    try:
        while written < target_lines:
            tbl = _chunk(rng, claim_no, claims_per_chunk, n_patients, n_providers)
            writer.write_table(tbl)
            written += tbl.num_rows
            claim_no += claims_per_chunk
            if verbose:
                print(f"\r   {written:,} / {target_lines:,} lines "
                      f"({written/target_lines*100:5.1f}%)", end="", flush=True)
    finally:
        writer.close()

    if verbose:
        print()
    size_mb = out.stat().st_size / 1024 / 1024
    return {"lines": written, "claims": claim_no, "patients": n_patients,
            "providers": n_providers, "path": str(out),
            "size_mb": round(size_mb, 1), "seconds": round(time.time() - t0, 1)}


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Generate a claim corpus at scale.")
    ap.add_argument("--lines", type=int, default=1_000_000)
    ap.add_argument("--out", default="./data/scale/corpus.parquet")
    args = ap.parse_args()

    print(f"generating ~{args.lines:,} claim lines ...")
    info = generate(args.lines, args.out)
    print(f"\n   lines     {info['lines']:,}")
    print(f"   claims    {info['claims']:,}")
    print(f"   patients  {info['patients']:,}")
    print(f"   providers {info['providers']:,}")
    print(f"   file      {info['path']}  ({info['size_mb']} MB)")
    print(f"   took      {info['seconds']}s")
