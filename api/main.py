"""MediGuard reviewer API.

Run from the repo root:
    uvicorn api.main:app --reload --port 8000

Interactive API docs: http://localhost:8000/docs
"""
from __future__ import annotations

import csv
import io
import json
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from api import repository as repo
from api.database import (approve_user, create_user, create_user_active,
                           decline_user, init_db, list_users, pending_count)
from api.security import (authenticate, create_access_token, get_current_user,
                           hash_password, require_role)
from api.settings import settings

app = FastAPI(title="MediGuard Reviewer API", version="2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings()["cors_origins"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    """Initialize database on startup."""
    init_db()
    from api.jobs import init_jobs_table
    init_jobs_table()


# ── Auth ─────────────────────────────────────────────────────────────────────

class LoginBody(BaseModel):
    username: str
    password: str


@app.post("/auth/login")
def login(body: LoginBody):
    try:
        user = authenticate(body.username, body.password)
    except ValueError as e:
        # pending / declined — give the reviewer a clear message
        raise HTTPException(status_code=403, detail=str(e))
    if not user:
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"name": user["username"], "role": user["role"], "full_name": user["full_name"]},
    }


class SignupBody(BaseModel):
    username: str
    full_name: str
    password: str


@app.post("/auth/signup")
def signup(body: SignupBody):
    """Self-service signup — creates a pending account."""
    if len(body.username.strip()) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters.")
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    if len(body.full_name.strip()) < 2:
        raise HTTPException(status_code=400, detail="Please enter your full name.")
    try:
        create_user(
            username=body.username.strip().lower(),
            full_name=body.full_name.strip(),
            password_hash=hash_password(body.password),
        )
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    return {"message": "Account request submitted. An admin will review it shortly."}


@app.get("/auth/me")
def me(user: dict = Depends(get_current_user)):
    return {"name": user["username"], "role": user["role"], "full_name": user.get("full_name", "")}


# ── Claims data ───────────────────────────────────────────────────────────────

@app.get("/api/overview")
def overview(_: dict = Depends(get_current_user)):
    return repo.overview()


@app.get("/api/queue")
def queue(mode: str = "needs_review", sort: str = "excess",
          minScore: float = 0.0, minExcess: float = 0.0, provider: str = "",
          _: dict = Depends(get_current_user)):
    return repo.queue(mode=mode, sort=sort, minScore=minScore,
                      minExcess=minExcess, provider=provider)


@app.get("/api/claims/{claim_id}")
def claim(claim_id: str, _: dict = Depends(get_current_user)):
    c = repo.claim(claim_id)
    if not c:
        raise HTTPException(status_code=404, detail="Claim not found")
    return c


class DecisionBody(BaseModel):
    claim_id: str
    decision: str
    note: str = ""


@app.post("/api/decisions")
def save_decision(body: DecisionBody, user: dict = Depends(get_current_user)):
    try:
        saved = repo.save_decision(body.claim_id, body.decision, user["username"], body.note)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"decision": saved["adjudicator_decision"], "by": saved["decided_by"],
            "ts": saved["decided_ts"], "note": saved["note"]}


@app.delete("/api/decisions/{claim_id}")
def reset_decision(claim_id: str, user: dict = Depends(get_current_user)):
    """Reset a decision — puts the claim back to open in the queue."""
    from app.review_logic import reset_decision as _reset
    path = settings()["paths"]["decisions"]
    removed = _reset(path, claim_id)
    if not removed:
        raise HTTPException(status_code=404, detail="No decision found for this claim.")
    return {"claim_id": claim_id, "reset_by": user["username"], "status": "reset"}


@app.get("/api/network")
def network(_: dict = Depends(get_current_user)):
    return repo.network()


@app.get("/api/models")
def models(_: dict = Depends(get_current_user)):
    return repo.models()


# ── Admin — user management ───────────────────────────────────────────────────

@app.get("/api/admin/users")
def get_users(status: str = "", admin: dict = Depends(require_role("admin"))):
    """List all users. Filter by status=pending|active|declined."""
    users = list_users(status if status else None)
    # never return password hashes to the frontend
    return [_safe_user(u) for u in users]


@app.get("/api/admin/pending-count")
def get_pending_count(_: dict = Depends(get_current_user)):
    """How many accounts are waiting for approval. Any logged-in user can see this
    (so the admin badge updates) but only admin can act on them."""
    return {"count": pending_count()}


class CreateUserBody(BaseModel):
    username: str
    full_name: str
    password: str
    role: str = "reviewer"


@app.post("/api/admin/users")
def admin_create_user(body: CreateUserBody, admin: dict = Depends(require_role("admin"))):
    """Admin creates an account directly — active immediately, no approval needed."""
    if body.role not in ("admin", "reviewer"):
        raise HTTPException(status_code=400, detail="Role must be 'admin' or 'reviewer'.")
    if len(body.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters.")
    try:
        user = create_user_active(
            username=body.username.strip().lower(),
            full_name=body.full_name.strip(),
            password_hash=hash_password(body.password),
            role=body.role,
            created_by=admin["username"],
        )
    except ValueError as e:
        raise HTTPException(status_code=409, detail=str(e))
    return _safe_user(user)


@app.post("/api/admin/users/{user_id}/approve")
def approve(user_id: int, admin: dict = Depends(require_role("admin"))):
    user = approve_user(user_id, admin["username"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found or not pending.")
    return _safe_user(user)


@app.post("/api/admin/users/{user_id}/decline")
def decline(user_id: int, _: dict = Depends(require_role("admin"))):
    user = decline_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found or not pending.")
    return _safe_user(user)


@app.post("/api/admin/rescore")
def rescore(user: dict = Depends(require_role("admin"))):
    repo.invalidate_verdicts()
    return {"status": "queued", "by": user["username"]}


def _safe_user(u: dict) -> dict:
    """Strip password hash before sending to frontend."""
    return {k: v for k, v in u.items() if k != "password_hash"}


# ── Upload ───────────────────────────────────────────────────────────────────

CORPUS_REQUIRED = [
    "claim_id", "patient_hash", "provider_id", "admission_date",
    "icd10_primary", "hbp_code", "billed_inr",
]


@app.post("/api/upload/csv")
async def upload_csv(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    """Upload a CSV of claims. Scored in the background — poll /api/upload/jobs for progress."""
    from api.jobs import create_job, run_scoring_job

    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="File must be a .csv")

    content = await file.read()
    try:
        text = content.decode("utf-8-sig")  # handles BOM from Excel
        reader = csv.DictReader(io.StringIO(text))
        rows = [r for r in reader]
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not read CSV: {e}")

    if not rows:
        raise HTTPException(status_code=400, detail="CSV is empty.")

    # validate required columns
    missing = [c for c in CORPUS_REQUIRED if c not in rows[0]]
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"Missing required columns: {', '.join(missing)}"
        )

    # cast numeric fields
    for r in rows:
        for f in ("billed_inr", "unit_price_inr", "quantity", "los_days"):
            if f in r:
                try: r[f] = float(r[f])
                except: pass

    job = create_job("csv", file.filename, user["username"], total=len(rows))
    run_scoring_job(job["id"], rows)
    return {"job_id": job["id"], "total": len(rows), "status": "queued",
            "message": f"Scoring {len(rows)} claims in the background."}


class SingleClaimBody(BaseModel):
    claim_id: str
    patient_hash: str
    provider_id: str
    admission_date: str          # YYYY-MM-DD
    discharge_date: str = ""
    icd10_primary: str = ""
    icd10_desc: str = ""
    hbp_code: str = ""
    hbp_desc: str = ""
    line_desc: str = ""
    billed_inr: float = 0.0
    los_days: int = 1
    provider_state: str = "MH"
    provider_name: str = ""
    quantity: float = 1.0
    unit_price_inr: float = 0.0


@app.post("/api/upload/single")
def upload_single(body: SingleClaimBody, user: dict = Depends(get_current_user)):
    """Submit a single claim for scoring. Runs in the background."""
    from api.jobs import create_job, run_scoring_job
    row = body.model_dump()
    row.setdefault("line_no", 1)
    row.setdefault("service_date", row["admission_date"])
    row.setdefault("source_system", "manual_upload")
    row.setdefault("claim_year", int(row["admission_date"][:4]))
    row.setdefault("claim_month", int(row["admission_date"][5:7]))
    job = create_job("single", f"single:{body.claim_id}", user["username"], total=1)
    run_scoring_job(job["id"], [row])
    return {"job_id": job["id"], "claim_id": body.claim_id,
            "status": "queued", "message": "Claim queued for scoring."}


@app.get("/api/upload/jobs")
def list_upload_jobs(user: dict = Depends(get_current_user)):
    """List upload jobs. Reviewers see their own; admins see all."""
    from api.jobs import list_jobs
    if user["role"] == "admin":
        return list_jobs()
    return list_jobs(uploaded_by=user["username"])


@app.get("/api/upload/jobs/{job_id}")
def get_upload_job(job_id: int, user: dict = Depends(get_current_user)):
    """Poll a specific job for progress."""
    from api.jobs import get_job
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found.")
    if user["role"] != "admin" and job["uploaded_by"] != user["username"]:
        raise HTTPException(status_code=403, detail="Not your job.")
    return job


@app.get("/health")
def health():
    return {"status": "ok", "claims": len(repo.load_verdicts()), "pending_users": pending_count()}
