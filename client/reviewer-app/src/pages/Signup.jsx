import { useState } from "react";
import { useNavigate, Navigate, Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../lib/ThemeContext";
import { api } from "../api/client";

export default function Signup() {
  const { user } = useAuth();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [form, setForm] = useState({ fullName: "", username: "", password: "", confirm: "" });
  const [err, setErr] = useState("");
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />;

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (form.password !== form.confirm) { setErr("Passwords don't match."); return; }
    if (form.password.length < 6) { setErr("Password must be at least 6 characters."); return; }
    setBusy(true);
    try {
      await api.signup(form.username.trim().toLowerCase(), form.fullName.trim(), form.password);
      setSuccess(true);
    } catch (e2) {
      setErr(e2.message || "Signup failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = {
    width: "100%", padding: "10px 14px", fontSize: 14,
    border: "1px solid var(--hair)", borderRadius: "var(--r-sm)",
    background: "var(--surface)", color: "var(--ink)",
    marginBottom: 14, outline: "none", fontFamily: "inherit",
  };
  const labelStyle = {
    display: "block", fontSize: 11, color: "var(--muted)",
    textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 5,
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "var(--bg)", position: "relative", overflow: "hidden" }}>
      {/* blobs */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0 }}>
        <div style={{ position: "absolute", width: 600, height: 400, top: -100, left: -100, borderRadius: "50%", background: "radial-gradient(circle,rgba(59,130,246,.1),transparent 70%)" }} />
        <div style={{ position: "absolute", width: 500, height: 350, bottom: -80, right: -80, borderRadius: "50%", background: "radial-gradient(circle,rgba(139,92,246,.1),transparent 70%)" }} />
      </div>

      {/* top controls */}
      <button onClick={toggle} style={{ position: "fixed", top: 20, right: 24, width: 40, height: 40, borderRadius: 12, border: "1px solid var(--hair)", background: "var(--surface)", cursor: "pointer", display: "grid", placeItems: "center", fontSize: 18, zIndex: 10 }}>
        {theme === "light" ? "☀️" : "🌙"}
      </button>
      <Link to="/" style={{ position: "fixed", top: 20, left: 24, fontSize: 13, color: "var(--muted)", textDecoration: "none", zIndex: 10 }}>← Back</Link>

      <div style={{ position: "relative", zIndex: 1, width: 420, background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r)", boxShadow: "var(--shadow)", padding: "36px 32px" }}>

        {/* logo */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, background: "linear-gradient(135deg,var(--c1),var(--c2))", display: "grid", placeItems: "center", flexShrink: 0 }}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L4 6v5c0 5.5 3.8 10.7 8 12 4.2-1.3 8-6.5 8-12V6L12 2z" />
              <line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" />
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18, color: "var(--ink)", lineHeight: 1 }}>MediGuard AI</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>Request reviewer access</div>
          </div>
        </div>

        <div style={{ fontSize: 13.5, color: "var(--muted)", marginBottom: 24, paddingBottom: 18, borderBottom: "1px solid var(--hair)", lineHeight: 1.6 }}>
          Fill in your details below. An admin will review your request and approve your account.
        </div>

        {success ? (
          <div style={{ textAlign: "center", padding: "10px 0" }}>
            <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
            <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 8, color: "var(--ink)" }}>Request sent!</div>
            <div style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, marginBottom: 24 }}>
              Your account is pending admin approval. You'll be able to sign in once an admin approves your request.
            </div>
            <button onClick={() => nav("/login")} style={{ background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", padding: "10px 24px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              Go to sign in →
            </button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label style={labelStyle}>Full name</label>
            <input type="text" placeholder="e.g. Priya Sharma" value={form.fullName} onChange={set("fullName")} required style={inputStyle} />

            <label style={labelStyle}>Username</label>
            <input type="text" placeholder="e.g. priya.sharma" value={form.username} onChange={set("username")} required style={inputStyle} />

            <label style={labelStyle}>Password</label>
            <input type="password" placeholder="At least 6 characters" value={form.password} onChange={set("password")} required style={inputStyle} />

            <label style={labelStyle}>Confirm password</label>
            <input type="password" placeholder="Same password again" value={form.confirm} onChange={set("confirm")} required style={{ ...inputStyle, marginBottom: err ? 12 : 20 }} />

            {err && (
              <div style={{ background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "9px 14px", fontSize: 13, marginBottom: 16 }}>
                {err}
              </div>
            )}

            <button type="submit" disabled={busy} style={{ width: "100%", padding: 12, background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.7 : 1 }}>
              {busy ? "Submitting…" : "Request access →"}
            </button>

            <div style={{ marginTop: 16, fontSize: 13, color: "var(--muted)", textAlign: "center" }}>
              Already have an account?{" "}
              <Link to="/login" style={{ color: "var(--a)", fontWeight: 600, textDecoration: "none" }}>Sign in</Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
