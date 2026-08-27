# MediGuard Reviewer API (FastAPI)

The backend that lets the React app read your real Delta tables. It reads the same
`config/config.yaml`, the same `reference/verdicts` and `reference/decisions`
tables, and reuses `app/review_logic.py` + `app/analytics.py` — so the API and the
Streamlit dashboard can never disagree. It does **not** use PySpark (it reads Delta
files directly with the `deltalake` library and serves JSON).

## Where it lives

```
mediguard-ai/
├── app/            # existing (reused by the API)
├── config/         # existing config.yaml  (+ users.yaml, created on first run)
├── data/           # existing Delta tables
├── api/            # ← this folder
└── client/reviewer-app/   # the React app
```

## Run it (from the repo root, with your venv active)

```bash
pip install -r api/requirements.txt
uvicorn api.main:app --reload --port 8000
```

On first start it creates `config/users.yaml` with two demo accounts and prints a
warning to change them:

- `admin` / `admin123` (role: admin)
- `reviewer1` / `review123` (role: reviewer)

Check it's alive: open http://localhost:8000/docs (interactive API docs) or
http://localhost:8000/health (should report your claim count).

## Point the React app at it

In `client/reviewer-app/`:

```bash
# create .env.local
echo "VITE_API_BASE=/api" > .env.local
npm run dev
```

Vite proxies `/api` and `/auth` to `http://localhost:8000` (already configured in
`vite.config.js`), so run both dev servers side by side. The app drops mock mode
and shows your real 2000 claims, real ring, real excess. Log in with the accounts
above.

## Managing users

```bash
python -m api.make_user <username> <role> <password>
# e.g.
python -m api.make_user alice reviewer "Str0ng-Passphrase"
python -m api.make_user admin admin  "Change-This-Now"
```

Passwords are stored in `config/users.yaml` as bcrypt hashes, never plaintext.

## Endpoints

| Method | Path                  | Role     | Backing logic                       |
|--------|-----------------------|----------|-------------------------------------|
| POST   | `/auth/login`         | –        | bcrypt verify → signed JWT          |
| GET    | `/auth/me`            | any      | echoes the token's user + role      |
| GET    | `/api/overview`       | any      | `analytics.*`                       |
| GET    | `/api/queue`          | any      | `review_logic.build_queue`          |
| GET    | `/api/claims/{id}`    | any      | one verdict + parsed evidence       |
| POST   | `/api/decisions`      | any      | `review_logic.save_decision`        |
| GET    | `/api/network`        | any      | `analytics.provider_network_data`   |
| GET    | `/api/models`         | any      | `eval/results/*.json`               |
| POST   | `/api/admin/rescore`  | admin    | drops the verdicts cache (stub)     |

## Security notes

- **Roles are enforced here, server-side** (`require_role`). The frontend hiding a
  button is cosmetic; this is the real control.
- `decided_by` is taken from the JWT, never from the request body — a reviewer
  can't record a decision under someone else's name.
- Set `MEDIGUARD_JWT_SECRET` to a long random value in production (defaults to a
  dev secret otherwise). Optionally set `MEDIGUARD_JWT_EXPIRE_MIN`.
- The API reuses your tested `save_decision`, which overwrites the decisions table
  keyed by claim_id. Fine for a small reviewer team; for many concurrent writers,
  move decisions to an append-only table or a database.

## Config

Delta paths come from `config/config.yaml` (`paths.reference`, `paths.corpus`),
resolved relative to the repo root — so it works no matter where you launch
uvicorn from.
