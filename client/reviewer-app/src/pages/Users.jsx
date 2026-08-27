import { useState } from "react";
import { api } from "../api/client";
import { useAsync } from "../lib/useAsync";
import { Loading, ErrorBox } from "./Overview";

export default function Users() {
  const [tab, setTab] = useState("pending");
  const [toast, setToast] = useState("");
  const [rev, setRev] = useState(0);
  const [showCreate, setShowCreate] = useState(false);

  const fire = (msg) => { setToast(msg); setTimeout(() => setToast(""), 2500); };
  const refresh = () => setRev((r) => r + 1);

  const { data: users, loading, error } = useAsync(
    () => api.adminGetUsers(tab === "all" ? "" : tab),
    [tab, rev]
  );

  async function approve(id, name) {
    try { await api.adminApprove(id); fire(`✓ ${name} approved — they can now sign in`); refresh(); }
    catch (e) { fire(`Error: ${e.message}`); }
  }
  async function decline(id, name) {
    try { await api.adminDecline(id); fire(`✗ ${name} declined`); refresh(); }
    catch (e) { fire(`Error: ${e.message}`); }
  }

  const tabs = ["pending", "active", "declined", "all"];
  const statusColor = { pending: "var(--warn)", active: "var(--good)", declined: "var(--bad)" };
  const statusBg = { pending: "var(--warn-wash)", active: "var(--good-wash)", declined: "var(--bad-wash)" };

  return (
    <div className="view">
      <div className="view-head">
        <h2>User management</h2>
        <p>Approve or decline reviewer access requests. You can also create accounts directly.</p>
      </div>

      {/* pending alert */}
      {tab !== "pending" && null}

      {/* tabs + create button */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", gap: 6, background: "var(--hair2)", padding: 4, borderRadius: "var(--r-sm)" }}>
          {tabs.map((t) => (
            <button key={t} onClick={() => setTab(t)} style={{
              fontFamily: "inherit", fontSize: 13, fontWeight: 600, padding: "6px 14px",
              borderRadius: "var(--r-sm)", border: "none", cursor: "pointer",
              background: tab === t ? "linear-gradient(135deg,var(--c1),var(--c2))" : "transparent",
              color: tab === t ? "#fff" : "var(--muted)",
            }}>
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <button onClick={() => setShowCreate(true)} style={{
          background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff",
          border: "none", padding: "9px 18px", borderRadius: "var(--r-sm)",
          fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer",
        }}>
          + Create account
        </button>
      </div>

      {/* create user modal */}
      {showCreate && <CreateUserForm onDone={() => { setShowCreate(false); refresh(); fire("Account created successfully"); }} onClose={() => setShowCreate(false)} />}

      {/* users table */}
      {loading && <Loading />}
      {error && <ErrorBox error={error} />}
      {users && (
        <div className="card">
          {users.length === 0 ? (
            <div style={{ textAlign: "center", color: "var(--muted)", padding: 48 }}>
              {tab === "pending" ? "No pending requests — you're all caught up." : `No ${tab} accounts.`}
            </div>
          ) : (
            <div style={{ overflow: "auto" }}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th><th>Username</th><th>Role</th>
                    <th>Status</th><th>Requested</th>
                    {tab === "pending" && <th>Actions</th>}
                    {tab === "active" && <th>Approved by</th>}
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="reveal-row">
                      <td style={{ fontWeight: 600 }}>{u.full_name || "—"}</td>
                      <td><span className="mono">{u.username}</span></td>
                      <td>
                        <span className="pill" style={{ color: u.role === "admin" ? "var(--a)" : "var(--muted)", background: u.role === "admin" ? "var(--pill)" : "var(--hair2)" }}>
                          {u.role}
                        </span>
                      </td>
                      <td>
                        <span className="pill" style={{ color: statusColor[u.status] || "var(--muted)", background: statusBg[u.status] || "var(--hair2)" }}>
                          {u.status}
                        </span>
                      </td>
                      <td style={{ color: "var(--muted)", fontSize: 12 }}>{u.created_at?.slice(0, 10) || "—"}</td>
                      {tab === "pending" && (
                        <td>
                          <div style={{ display: "flex", gap: 8 }}>
                            <button onClick={() => approve(u.id, u.full_name)} style={{ background: "var(--good)", color: "#fff", border: "none", padding: "5px 14px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                              ✓ Approve
                            </button>
                            <button onClick={() => decline(u.id, u.full_name)} style={{ background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", padding: "5px 14px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                              ✗ Decline
                            </button>
                          </div>
                        </td>
                      )}
                      {tab === "active" && (
                        <td style={{ color: "var(--muted)", fontSize: 12 }}>{u.approved_by || "—"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function CreateUserForm({ onDone, onClose }) {
  const [form, setForm] = useState({ username: "", fullName: "", password: "", role: "reviewer" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault(); setErr("");
    if (form.password.length < 6) { setErr("Password must be at least 6 characters."); return; }
    setBusy(true);
    try {
      await api.adminCreateUser(form.username.trim().toLowerCase(), form.fullName.trim(), form.password, form.role);
      onDone();
    } catch (e2) { setErr(e2.message || "Failed to create account."); }
    finally { setBusy(false); }
  }

  const inputStyle = { width: "100%", padding: "9px 12px", fontSize: 13, border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", background: "var(--surface)", color: "var(--ink)", marginBottom: 12, outline: "none", fontFamily: "inherit" };
  const labelStyle = { display: "block", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 4 };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
      <div style={{ background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r)", padding: "28px 28px", width: 400, boxShadow: "var(--shadow)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: "var(--ink)" }}>Create account</div>
          <button onClick={onClose} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "var(--muted)" }}>×</button>
        </div>
        <form onSubmit={submit}>
          <label style={labelStyle}>Full name</label>
          <input type="text" placeholder="e.g. Rahul Gupta" value={form.fullName} onChange={set("fullName")} required style={inputStyle} />
          <label style={labelStyle}>Username</label>
          <input type="text" placeholder="e.g. rahul.gupta" value={form.username} onChange={set("username")} required style={inputStyle} />
          <label style={labelStyle}>Password</label>
          <input type="password" placeholder="At least 6 characters" value={form.password} onChange={set("password")} required style={inputStyle} />
          <label style={labelStyle}>Role</label>
          <select value={form.role} onChange={set("role")} style={{ ...inputStyle, marginBottom: err ? 8 : 18 }}>
            <option value="reviewer">Reviewer</option>
            <option value="admin">Admin</option>
          </select>
          {err && <div style={{ background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "8px 12px", fontSize: 12.5, marginBottom: 12 }}>{err}</div>}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" onClick={onClose} style={{ flex: 1, padding: "10px", background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--ink)" }}>Cancel</button>
            <button type="submit" disabled={busy} style={{ flex: 2, padding: "10px", background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer" }}>
              {busy ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
