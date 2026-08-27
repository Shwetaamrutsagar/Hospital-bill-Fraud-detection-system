"""Benchmark: does the pipeline survive deployment-scale data, and where does
in-memory processing actually break?

WHAT IS MEASURED
Three operations from the real batch layer, run identically in pandas and Spark:
  1. baselines      - group-by aggregation over every claim line
  2. provider_edges - self-join across patients to find shared-patient links
  3. history        - sort + window functions over each patient's visit sequence

WHY EACH TRIAL RUNS IN A SEPARATE PROCESS
When pandas exhausts memory it is usually killed by the operating system (SIGKILL)
rather than raising a catchable MemoryError. An in-process try/except would not
survive to report the failure — the whole benchmark would die with it. Each trial
therefore runs as a subprocess, and a kill is recorded as a result rather than
ending the run.

HONESTY REQUIREMENT
The report includes sizes where Spark is SLOWER than pandas. At small scale it always
is, because JVM startup and shuffle overhead dominate real work. Publishing only the
sizes where Spark wins would be advocacy, not measurement.
"""
import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

RESULTS = Path("./eval/results/scale_benchmark.json")


# --------------------------------------------------------------------- operations
def run_pandas(path: str, op: str) -> dict:
    import pandas as pd

    t0 = time.time()
    df = pd.read_parquet(path)
    read_s = time.time() - t0

    t1 = time.time()
    if op == "baselines":
        out = (df.groupby(["hbp_code", "provider_state"])["billed_inr"]
                 .agg(["count", "mean",
                       lambda s: s.quantile(0.25),
                       lambda s: s.quantile(0.50),
                       lambda s: s.quantile(0.95)]))
        n = len(out)
    elif op == "provider_edges":
        pp = df[["patient_hash", "provider_id"]].drop_duplicates()
        j = pp.merge(pp, on="patient_hash", suffixes=("_a", "_b"))
        j = j[j["provider_id_a"] < j["provider_id_b"]]
        out = (j.groupby(["provider_id_a", "provider_id_b"])["patient_hash"]
                .nunique())
        n = len(out)
    elif op == "history":
        claims = (df.groupby(["claim_id", "patient_hash", "provider_id"], as_index=False)
                    .agg(admission_date=("admission_date", "min"),
                         discharge_date=("discharge_date", "max"),
                         billed_inr=("billed_inr", "sum")))
        claims = claims.sort_values(["patient_hash", "admission_date", "claim_id"])
        g = claims.groupby("patient_hash")
        claims["prior_claims"] = g.cumcount()
        claims["prev_discharge"] = g["discharge_date"].shift(1)
        n = len(claims)
    else:
        raise ValueError(op)

    return {"engine": "pandas", "op": op, "rows_in": len(df), "rows_out": int(n),
            "read_s": round(read_s, 2), "compute_s": round(time.time() - t1, 2),
            "total_s": round(time.time() - t0, 2), "status": "ok"}


def run_spark(path: str, op: str, driver_memory: str = "2g") -> dict:
    from pyspark.sql import SparkSession, Window
    from pyspark.sql import functions as F

    t0 = time.time()
    spark = (SparkSession.builder.appName(f"scale-{op}")
             .master("local[*]")
             .config("spark.driver.memory", driver_memory)
             .config("spark.ui.enabled", "false")
             .config("spark.sql.shuffle.partitions", "8")
             .getOrCreate())
    spark.sparkContext.setLogLevel("ERROR")
    startup_s = time.time() - t0

    t1 = time.time()
    df = spark.read.parquet(path)
    rows_in = df.count()
    read_s = time.time() - t1

    t2 = time.time()
    if op == "baselines":
        out = (df.groupBy("hbp_code", "provider_state")
                 .agg(F.count("*").alias("n"),
                      F.expr("percentile(billed_inr, 0.25)").alias("p25"),
                      F.expr("percentile(billed_inr, 0.50)").alias("p50"),
                      F.expr("percentile(billed_inr, 0.95)").alias("p95")))
    elif op == "provider_edges":
        pp = df.select("patient_hash", "provider_id").distinct()
        a = pp.withColumnRenamed("provider_id", "provider_a")
        b = pp.withColumnRenamed("provider_id", "provider_b")
        out = (a.join(b, on="patient_hash")
                .filter(F.col("provider_a") < F.col("provider_b"))
                .groupBy("provider_a", "provider_b")
                .agg(F.countDistinct("patient_hash").alias("shared")))
    elif op == "history":
        claims = (df.groupBy("claim_id", "patient_hash", "provider_id")
                    .agg(F.min("admission_date").alias("admission_date"),
                         F.max("discharge_date").alias("discharge_date"),
                         F.sum("billed_inr").alias("billed_inr")))
        w = Window.partitionBy("patient_hash").orderBy("admission_date", "claim_id")
        out = (claims
               .withColumn("prior_claims",
                           F.count("*").over(w.rowsBetween(Window.unboundedPreceding, -1)))
               .withColumn("prev_discharge", F.lag("discharge_date").over(w)))
    else:
        raise ValueError(op)

    n = out.count()          # force the computation
    compute_s = time.time() - t2
    spark.stop()

    return {"engine": "spark", "op": op, "rows_in": rows_in, "rows_out": int(n),
            "startup_s": round(startup_s, 2), "read_s": round(read_s, 2),
            "compute_s": round(compute_s, 2),
            "total_s": round(time.time() - t0, 2), "status": "ok"}


# --------------------------------------------------------------------- harness
def _trial(engine: str, path: str, op: str, timeout_s: int, driver_memory: str) -> dict:
    """Run one trial in a child process so an OOM kill is recorded, not fatal."""
    cmd = [sys.executable, __file__, "--worker", "--engine", engine,
           "--path", path, "--op", op, "--driver-memory", driver_memory]
    t0 = time.time()
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout_s)
    except subprocess.TimeoutExpired:
        return {"engine": engine, "op": op, "status": "timeout",
                "total_s": timeout_s}

    if p.returncode == 0:
        for line in reversed(p.stdout.splitlines()):
            if line.startswith("{"):
                return json.loads(line)
        return {"engine": engine, "op": op, "status": "no_result"}

    # negative return code == killed by a signal; -9 is the OOM killer
    killed = p.returncode < 0
    reason = "killed_by_os_oom" if p.returncode in (-9, 137) else "error"
    if "MemoryError" in p.stderr:
        reason = "memory_error"
    return {"engine": engine, "op": op, "status": reason,
            "returncode": p.returncode, "total_s": round(time.time() - t0, 2),
            "stderr_tail": p.stderr.strip().splitlines()[-1][:200] if p.stderr.strip() else ""}


def benchmark(sizes: list[int], ops: list[str], timeout_s: int = 900,
              driver_memory: str = "2g", keep_data: bool = False) -> list[dict]:
    from eval.generate_scale import generate

    results = []
    pandas_dead: set[str] = set()      # ops where pandas has already failed

    for size in sizes:
        path = f"./data/scale/corpus_{size}.parquet"
        print(f"\n{'='*66}\nSIZE: ~{size:,} claim lines\n{'='*66}")
        info = generate(size, path, verbose=False)
        print(f"  generated {info['lines']:,} lines  ({info['size_mb']} MB), "
              f"{info['patients']:,} patients, {info['providers']:,} providers")

        for op in ops:
            print(f"\n  -- {op} --")

            if op in pandas_dead:
                print("     pandas : skipped (already failed at a smaller size)")
                results.append({"size": size, "engine": "pandas", "op": op,
                                "status": "skipped_after_failure"})
            else:
                r = _trial("pandas", path, op, timeout_s, driver_memory)
                r["size"] = size
                results.append(r)
                if r["status"] == "ok":
                    print(f"     pandas : {r['total_s']:>7.2f}s  "
                          f"(read {r['read_s']}s + compute {r['compute_s']}s)")
                else:
                    print(f"     pandas : FAILED — {r['status']}")
                    pandas_dead.add(op)

            r = _trial("spark", path, op, timeout_s, driver_memory)
            r["size"] = size
            results.append(r)
            if r["status"] == "ok":
                print(f"     spark  : {r['total_s']:>7.2f}s  "
                      f"(startup {r['startup_s']}s + read {r['read_s']}s "
                      f"+ compute {r['compute_s']}s)")
            else:
                print(f"     spark  : FAILED — {r['status']}")

        if not keep_data:
            Path(path).unlink(missing_ok=True)

    return results


def report(results: list[dict]):
    print(f"\n{'='*66}\nRESULTS\n{'='*66}")
    ops = sorted({r["op"] for r in results})
    for op in ops:
        print(f"\n{op}")
        print(f"  {'rows':>12} {'pandas':>14} {'spark':>14}   {'verdict':<24}")
        sizes = sorted({r["size"] for r in results if r.get("op") == op})
        for size in sizes:
            p = next((r for r in results
                      if r.get("op") == op and r["engine"] == "pandas"
                      and r["size"] == size), None)
            s = next((r for r in results
                      if r.get("op") == op and r["engine"] == "spark"
                      and r["size"] == size), None)
            ptxt = f"{p['total_s']:.2f}s" if p and p["status"] == "ok" else \
                   (p["status"] if p else "—")
            stxt = f"{s['total_s']:.2f}s" if s and s["status"] == "ok" else \
                   (s["status"] if s else "—")
            if p and s and p["status"] == "ok" and s["status"] == "ok":
                verdict = ("pandas faster" if p["total_s"] < s["total_s"]
                           else "spark faster")
                verdict += f" ({max(p['total_s'], s['total_s'])/max(min(p['total_s'], s['total_s']), 0.01):.1f}x)"
            elif p and p["status"] != "ok" and s and s["status"] == "ok":
                verdict = "PANDAS FAILED, spark ok"
            else:
                verdict = "—"
            print(f"  {size:>12,} {ptxt:>14} {stxt:>14}   {verdict:<24}")

    RESULTS.parent.mkdir(parents=True, exist_ok=True)
    RESULTS.write_text(json.dumps(results, indent=2))
    print(f"\nsaved to {RESULTS}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--worker", action="store_true", help="internal: run one trial")
    ap.add_argument("--engine", default="pandas")
    ap.add_argument("--path", default="")
    ap.add_argument("--op", default="baselines")
    ap.add_argument("--driver-memory", default="2g")
    ap.add_argument("--sizes", default="200000,1000000,5000000")
    ap.add_argument("--ops", default="baselines,provider_edges,history")
    ap.add_argument("--timeout", type=int, default=900)
    ap.add_argument("--keep-data", action="store_true")
    a = ap.parse_args()

    if a.worker:
        fn = run_pandas if a.engine == "pandas" else run_spark
        res = fn(a.path, a.op) if a.engine == "pandas" \
            else fn(a.path, a.op, a.driver_memory)
        print(json.dumps(res))
    else:
        sizes = [int(x) for x in a.sizes.split(",")]
        ops = a.ops.split(",")
        report(benchmark(sizes, ops, a.timeout, a.driver_memory, a.keep_data))
