/*
 * One place that talks to the backend. Every screen calls these functions —
 * none of them fetch directly. That means when the FastAPI backend is ready you
 * change only this file (flip VITE_API_BASE off "mock"), not the whole app.
 *
 * MOCK MODE (default): resolves from bundled sample data so the UI runs with no
 * server. Login is simulated against a small fixed user set that mirrors the
 * "simple config file" you'll put on the backend (see src/config/users.example.yaml).
 *
 * REAL MODE: set VITE_API_BASE=/api in .env.local. Requests carry the JWT as a
 * Bearer token; the FastAPI side verifies it and enforces the role.
 */
import mock from "../data/mockData.json";

const MODE = import.meta.env.VITE_API_BASE || "real";
const MOCK = MODE === "mock";
const BASE = ""; // always empty — /auth and /api are proxied by Vite to port 8000
const TOKEN_KEY = "mediguard.token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

/* ---- mock user store (backend replaces this with config/users.yaml) ---- */
const MOCK_USERS = {
  admin: { password: "admin123", role: "admin", name: "admin" },
  reviewer1: { password: "review123", role: "reviewer", name: "reviewer1" },
};

/* mock "JWT": a decodable stub, NOT secure — the real token is signed server-side */
function mockSign(user) {
  return "mock." + btoa(JSON.stringify({ sub: user.name, role: user.role, exp: Date.now() + 8 * 3600e3 }));
}
export function decodeToken(token) {
  try {
    if (token?.startsWith("mock.")) return JSON.parse(atob(token.slice(5)));
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload;
  } catch { return null; }
}

async function real(path, opts = {}) {
  const res = await fetch(BASE + path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      ...(opts.headers || {}),
    },
  });
  if (res.status === 401) { setToken(null); throw new Error("Session expired — please sign in again."); }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || `Request failed (${res.status})`);
  return res.json();
}

/* ---- decisions live in-memory in mock mode; the API owns them for real ---- */
const mockDecisions = {};

/* ---- public API ---- */
export const api = {
  async login(username, password) {
    if (MOCK) {
      await wait(300);
      const u = MOCK_USERS[username];
      if (!u || u.password !== password) throw new Error("Invalid username or password.");
      const token = mockSign(u);
      setToken(token);
      return { token, user: { name: u.name, role: u.role } };
    }
    const data = await real("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) });
    setToken(data.access_token);
    return { token: data.access_token, user: data.user };
  },

  logout() { setToken(null); },

  async overview() {
    if (MOCK) { await wait(120); return computeOverview(mock.verdicts, mock.providers); }
    return real("/api/overview");
  },

  async queue(params = {}) {
    if (MOCK) { await wait(120); return buildQueue(mock.verdicts, mockDecisions, params); }
    const qs = new URLSearchParams(params).toString();
    return real(`/api/queue?${qs}`);
  },

  async claim(id) {
    if (MOCK) { await wait(80); const v = mock.verdicts.find((x) => x.claim_id === id); return { ...v, decision: mockDecisions[id] || null }; }
    return real(`/api/claims/${id}`);
  },

  async saveDecision(id, decision, note, reviewer) {
    if (MOCK) { await wait(150); mockDecisions[id] = { decision, by: reviewer, note, ts: new Date().toISOString().slice(0, 19) }; return mockDecisions[id]; }
    return real(`/api/decisions`, { method: "POST", body: JSON.stringify({ claim_id: id, decision, note }) });
  },

  async network() {
    if (MOCK) { await wait(120); return { providers: mock.providers, edges: mock.edges }; }
    return real("/api/network");
  },

  async models() {
    if (MOCK) { await wait(120); return mock.bench; }
    return real("/api/models");
  },

  async resetDecision(claim_id) {
    if (MOCK) { await wait(150); return { claim_id, status: "reset" }; }
    return real(`/api/decisions/${claim_id}`, { method: "DELETE" });
  },

  async uploadCSV(file) {
    if (MOCK) { await wait(500); return { job_id: 1, total: 10, status: "queued", message: "Mock: 10 claims queued" }; }
    const form = new FormData();
    form.append("file", file);
    const res = await fetch("/api/upload/csv", {
      method: "POST",
      headers: { ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}) },
      body: form,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail || `Upload failed (${res.status})`);
    return res.json();
  },

  async uploadSingle(claim) {
    if (MOCK) { await wait(300); return { job_id: 2, claim_id: claim.claim_id, status: "queued" }; }
    return real("/api/upload/single", { method: "POST", body: JSON.stringify(claim) });
  },

  async getUploadJobs() {
    if (MOCK) { await wait(100); return []; }
    return real("/api/upload/jobs");
  },

  async getUploadJob(jobId) {
    if (MOCK) { await wait(100); return { id: jobId, status: "done", total: 10, scored: 10 }; }
    return real(`/api/upload/jobs/${jobId}`);
  },
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---- mock analytics (mirror app/analytics.py + review_logic.py) ---- */
function computeOverview(V, PROV) {
  const flagged = V.filter((v) => v.recommended_action !== "AUTO_APPROVE");
  const billed = V.reduce((a, v) => a + +v.billed_total_inr, 0);
  const excess = flagged.reduce((a, v) => a + +v.estimated_excess_inr, 0);

  const bins = 10, counts = Array(bins).fill(0);
  V.forEach((v) => { counts[Math.floor(Math.min(v.fraud_score, 0.999) * bins)]++; });

  const order = ["AUTO_APPROVE", "REVIEW_IF_CAPACITY", "HUMAN_REVIEW", "HOLD_AND_ROUTE_TO_SIU"];
  const mix = {}; order.forEach((a) => (mix[a] = 0)); V.forEach((v) => mix[v.recommended_action]++);

  const rl = { R1_overbilling: "Overbilling", R2_dx_procedure_fit: "Diagnosis mismatch", R3_stay_logic: "Stay logic", R4_cost_outlier: "Cost outlier" };
  const cnt = {}, mon = {}; Object.keys(rl).forEach((r) => { cnt[r] = 0; mon[r] = 0; });
  flagged.forEach((v) => (v.verdict_json.evidence.rules_baseline || []).forEach((f) => {
    if (cnt[f.rule] != null) { cnt[f.rule]++; mon[f.rule] += +f.excess_inr || 0; }
  }));

  const pm = {}, pf = {}, pt = {};
  V.forEach((v) => { const p = v.provider_id; pt[p] = (pt[p] || 0) + 1;
    if (v.recommended_action !== "AUTO_APPROVE") { pm[p] = (pm[p] || 0) + +v.estimated_excess_inr; pf[p] = (pf[p] || 0) + 1; } });
  const ringSet = new Set(PROV.filter((p) => p.is_ring).map((p) => p.provider_id));
  const topProviders = Object.keys(pm).sort((a, b) => pm[b] - pm[a]).slice(0, 10)
    .map((p) => ({ provider_id: p, excess: pm[p], flag_rate: pf[p] / pt[p], is_ring: ringSet.has(p) }));

  return {
    summary: {
      total: V.length, providers: PROV.length, flagged: flagged.length,
      flagPct: +(flagged.length / V.length * 100).toFixed(1),
      billed, excess, excessPct: +(excess / billed * 100).toFixed(2),
    },
    scoreDist: { counts, labels: counts.map((_, i) => `${(i / bins).toFixed(1)}-${((i + 1) / bins).toFixed(1)}`) },
    routing: order.filter((a) => mix[a]).map((a) => ({ action: a, count: mix[a] })),
    patterns: Object.keys(rl).filter((r) => cnt[r]).sort((a, b) => cnt[b] - cnt[a])
      .map((r) => ({ pattern: rl[r], count: cnt[r], excess: mon[r] })),
    topProviders,
  };
}

function buildQueue(V, decisions, { mode = "needs_review", sort = "excess", minScore = 0, minExcess = 0, provider = "" }) {
  let out = V.filter((v) => {
    const decided = decisions[v.claim_id];
    if (mode === "needs_review" && (v.recommended_action === "AUTO_APPROVE" || decided)) return false;
    if (mode === "decided" && !decided) return false;
    if (v.fraud_score < minScore) return false;
    if (v.estimated_excess_inr < minExcess) return false;
    if (provider && v.provider_id !== provider.toUpperCase()) return false;
    return true;
  });
  const key = { excess: "estimated_excess_inr", score: "fraud_score", findings: "n_findings" }[sort];
  out.sort((a, b) => b[key] - a[key]);

  const flagged = V.filter((v) => v.recommended_action !== "AUTO_APPROVE");
  return {
    rows: out.slice(0, 200).map((v) => ({ ...v, decision: decisions[v.claim_id] || null })),
    summary: {
      inView: out.length,
      outstanding: flagged.filter((v) => !decisions[v.claim_id]).length,
      stake: flagged.reduce((a, v) => a + +v.estimated_excess_inr, 0),
    },
  };
}

// ── New auth + user management calls ──────────────────────────────────────
Object.assign(api, {
  async signup(username, fullName, password) {
    return real("/auth/signup", {
      method: "POST",
      body: JSON.stringify({ username, full_name: fullName, password }),
    });
  },
  async pendingCount() {
    if (MOCK) return { count: 0 };
    return real("/api/admin/pending-count");
  },
  async adminGetUsers(status = "") {
    if (MOCK) return [];
    return real(`/api/admin/users${status ? `?status=${status}` : ""}`);
  },
  async adminApprove(userId) {
    return real(`/api/admin/users/${userId}/approve`, { method: "POST" });
  },
  async adminDecline(userId) {
    return real(`/api/admin/users/${userId}/decline`, { method: "POST" });
  },
  async adminCreateUser(username, fullName, password, role) {
    return real("/api/admin/users", {
      method: "POST",
      body: JSON.stringify({ username, full_name: fullName, password, role }),
    });
  },
});
