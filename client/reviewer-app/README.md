# MediGuard AI — Reviewer dashboard (React)

A login-gated reviewer console for the MediGuard fraud-detection pipeline.
Two roles: **reviewer** (queue + decisions) and **admin** (everything, plus the
System health actions).

## Run it now (no backend needed)

```bash
npm install
npm run dev
```

Open the printed URL and sign in with a demo account:

- `admin` / `admin123`
- `reviewer1` / `review123`

The app starts in **mock mode**: every screen resolves from bundled sample data
(`src/data/mockData.json`) and login is simulated. Nothing talks to a server yet,
so you can see the whole UI before the API exists.

## What's here

```
src/
  api/client.js        one place that talks to the backend (real + mock)
  auth/AuthContext.jsx login/logout, current user + role, session restore
  auth/ProtectedRoute  redirects to /login; optional role gate
  components/Layout     sidebar (role-aware) + topbar + reviewer identity
  components/charts     SVG charts (score meter, bars, histogram, network)
  pages/                Login, Overview, Queue, Network, Models, Streaming, System
  config/users.example.yaml   the backend user store you'll fill in next
```

## Wiring it to the real backend

You (or I, next) build a small FastAPI service that imports your existing
`app/review_logic.py` and `app/analytics.py`. It exposes:

| Frontend call            | Endpoint                | Backend reuse                     |
|--------------------------|-------------------------|-----------------------------------|
| `api.login`              | `POST /auth/login`      | verify against `config/users.yaml`, return JWT |
| `api.overview`           | `GET  /api/overview`    | `analytics.money_summary` + friends |
| `api.queue`              | `GET  /api/queue`       | `review_logic.build_queue`        |
| `api.claim`              | `GET  /api/claims/{id}` | one verdict row                   |
| `api.saveDecision`       | `POST /api/decisions`   | `review_logic.save_decision`      |
| `api.network`            | `GET  /api/network`     | `analytics.provider_network_data` |
| `api.models`             | `GET  /api/models`      | `eval/results/*.json`             |

Then flip one switch:

```bash
cp .env.example .env.local
# set VITE_API_BASE=/api
npm run dev
```

The dev server proxies `/api` and `/auth` to `http://localhost:8000` (see
`vite.config.js`). Only `src/api/client.js` changes behaviour — the screens don't.

## Security notes (read before production)

- **Roles are enforced on the server, not here.** `ProtectedRoute` and the
  disabled admin buttons only decide what to *render*. The API must independently
  reject unauthorized calls — anyone can hit it directly.
- The mock token is a decodable stub. The real token is a JWT signed on the
  backend with a secret and an expiry.
- The current `save_decision` overwrites the whole decisions table. With multiple
  reviewers hitting the API at once, move `decisions` to an append-only table or a
  real database so concurrent saves don't clobber each other.

## Recommended next additions

- `@tanstack/react-query` in place of `src/lib/useAsync.js` for caching + refetch
  (call sites stay identical).
- A UI/component library if you want richer tables and forms.
