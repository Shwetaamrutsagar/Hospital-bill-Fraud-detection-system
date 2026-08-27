"""Settings for the API — Delta paths, JWT, and the users file.

Reads config/config.yaml directly with PyYAML. We intentionally do NOT import
config.spark_config here: that module builds a SparkSession and pulls in PySpark,
which the API has no need for. The API only reads Delta files (via the lightweight
`deltalake` library) and serves JSON.
"""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

import yaml

# repo root = the folder that contains app/, config/, data/, api/
REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPO_ROOT / "config" / "config.yaml"


def _resolve(p: str) -> str:
    """config.yaml uses paths like ./data/reference — resolve them against the
    repo root so the API works no matter what directory uvicorn is started from."""
    path = Path(p)
    return str(path if path.is_absolute() else (REPO_ROOT / path).resolve())


@lru_cache
def settings() -> dict:
    with open(CONFIG_PATH) as f:
        cfg = yaml.safe_load(f)

    ref = _resolve(cfg["paths"]["reference"])
    corpus = _resolve(cfg["paths"]["corpus"])

    return {
        "paths": {
            "reference": ref,
            "corpus": corpus,
            "verdicts": f"{ref}/verdicts",
            "decisions": f"{ref}/decisions",
            "provider_risk": f"{ref}/provider_risk",
            "ring_truth": f"{ref}/ring_truth",
        },
        "eval_results": str(REPO_ROOT / "eval" / "results"),
        "users_file": str(REPO_ROOT / "config" / "users.yaml"),
        "thresholds": cfg.get("thresholds", {}),
        # --- auth ---
        # In production set MEDIGUARD_JWT_SECRET to a long random value.
        "jwt_secret": os.environ.get("MEDIGUARD_JWT_SECRET", "dev-secret-change-me"),
        "jwt_algorithm": "HS256",
        "jwt_expire_minutes": int(os.environ.get("MEDIGUARD_JWT_EXPIRE_MIN", "480")),
        # Vite dev server origins allowed to call the API directly (CORS).
        "cors_origins": ["http://localhost:5173", "http://127.0.0.1:5173"],
    }
