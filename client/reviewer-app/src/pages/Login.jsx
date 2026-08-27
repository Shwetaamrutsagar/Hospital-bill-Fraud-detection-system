import { useState } from "react";
import { useNavigate, useLocation, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useTheme } from "../lib/ThemeContext";

export default function Login() {
  const { login, user } = useAuth();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const loc = useLocation();
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/dashboard" replace />;

  async function submit(e) {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await login(username.trim(), password);
      nav(loc.state?.from || "/dashboard", { replace: true });
    } catch (e2) {
      setErr(e2.message || "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{
      minHeight: "100vh", display: "grid", placeItems: "center",
      background: "var(--bg)", position: "relative", overflow: "hidden",
    }}>

      {/* ambient blobs */}
      <div style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0 }}>
        <div style={{ position: "absolute", width: 600, height: 400, top: -100, right: -100, borderRadius: "50%", background: "radial-gradient(circle,rgba(139,92,246,.12),transparent 70%)" }} />
        <div style={{ position: "absolute", width: 500, height: 350, bottom: -80, left: -80, borderRadius: "50%", background: "radial-gradient(circle,rgba(59,130,246,.1),transparent 70%)" }} />
      </div>

      {/* theme toggle top-right */}
      <button onClick={toggle} style={{ position: "fixed", top: 20, right: 24, width: 40, height: 40, borderRadius: 12, border: "1px solid var(--hair)", background: "var(--surface)", cursor: "pointer", display: "grid", placeItems: "center", fontSize: 18, zIndex: 10 }} title="Toggle theme">
        {theme === "light" ? "☀️" : "🌙"}
      </button>

      {/* back to landing */}
      <a href="/" style={{ position: "fixed", top: 20, left: 24, fontSize: 13, color: "var(--muted)", display: "flex", alignItems: "center", gap: 6, textDecoration: "none", zIndex: 10 }}>
        ← Back
      </a>

      <form onSubmit={submit} style={{ position: "relative", zIndex: 1, width: 400, background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r)", boxShadow: "var(--shadow)", padding: "36px 32px" }}>

        {/* logo + title */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <div style={{ width: 44, height: 44, borderRadius: 14, background: "linear-gradient(135deg,var(--c1),var(--c2))", display: "grid", placeItems: "center", flexShrink: 0, boxShadow: theme === "dark" ? "0 0 20px rgba(0,255,136,.25)" : "0 4px 14px rgba(59,130,246,.3)" }}>
            {/* shield + cross icon */}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2L4 6v5c0 5.5 3.8 10.7 8 12 4.2-1.3 8-6.5 8-12V6L12 2z" />
              <line x1="12" y1="8" x2="12" y2="16" />
              <line x1="8" y1="12" x2="16" y2="12" />
            </svg>
          </div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 18, color: "var(--ink)", lineHeight: 1 }}>MediGuard AI</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>Claim Integrity Console</div>
          </div>
        </div>

        <div style={{ fontSize: 14, color: "var(--muted)", marginBottom: 28, paddingBottom: 20, borderBottom: "1px solid var(--hair)" }}>
          Sign in to review flagged claims
        </div>

        {/* username */}
        <label style={{ display: "block", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 6 }}>Username</label>
        <input
          type="text" value={username} onChange={(e) => setU(e.target.value)}
          autoFocus autoComplete="username"
          style={{ width: "100%", padding: "10px 14px", fontSize: 14, border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", background: "var(--surface)", color: "var(--ink)", marginBottom: 16, outline: "none" }}
        />

        {/* password */}
        <label style={{ display: "block", fontSize: 11, color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 6 }}>Password</label>
        <input
          id="p" type="password" value={password} onChange={(e) => setP(e.target.value)}
          autoComplete="current-password"
          style={{ width: "100%", padding: "10px 14px", fontSize: 14, border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", background: "var(--surface)", color: "var(--ink)", marginBottom: err ? 12 : 20, outline: "none" }}
        />

        {/* error */}
        {err && (
          <div style={{ background: "var(--bad-wash)", color: "var(--bad)", border: "1px solid var(--hair)", borderRadius: "var(--r-sm)", padding: "9px 14px", fontSize: 13, marginBottom: 16 }}>
            {err}
          </div>
        )}

        {/* submit */}
        <button
          type="submit" disabled={busy}
          style={{ width: "100%", padding: "12px", background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 14, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.7 : 1, boxShadow: theme === "dark" ? "0 0 16px rgba(0,255,136,.2)" : "0 4px 14px rgba(59,130,246,.25)" }}
        >
          {busy ? "Signing in…" : "Sign in →"}
        </button>

        {/* hint */}
        <div style={{ marginTop: 16, fontSize: 13, color: "var(--muted)", textAlign: "center" }}>
          Don't have an account?{" "}
          <a href="/signup" style={{ color: "var(--a)", fontWeight: 600, textDecoration: "none" }}>Request access</a>
        </div>
        <div style={{ marginTop: 12, fontSize: 12, color: "var(--faint)", textAlign: "center", lineHeight: 1.8 }}>
          Demo accounts<br />
          <code style={{ fontFamily: "var(--mono)", background: "var(--hair2)", padding: "1px 7px", borderRadius: 4, color: "var(--muted)", fontSize: 12 }}>admin / admin123</code>
          {" · "}
          <code style={{ fontFamily: "var(--mono)", background: "var(--hair2)", padding: "1px 7px", borderRadius: 4, color: "var(--muted)", fontSize: 12 }}>reviewer1 / review123</code>
        </div>
      </form>
    </div>
  );
}
