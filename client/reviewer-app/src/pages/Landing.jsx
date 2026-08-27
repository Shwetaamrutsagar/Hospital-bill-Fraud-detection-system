import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";

const STEPS = [
  {
    n: "1",
    emoji: "🔍",
    title: "Automatic checks",
    desc: "Every claim is tested against 4 rules — overbilling, wrong diagnosis, unusual stay length, and cost outliers. Exact rupee figures, no guessing.",
  },
  {
    n: "2",
    emoji: "🤖",
    title: "AI scoring",
    desc: "LightGBM assigns a fraud score from 0 to 1. SHAP values show exactly which factors pushed the score up or down, so you understand why a claim was flagged.",
  },
  {
    n: "3",
    emoji: "🔗",
    title: "Ring detection",
    desc: "Shared-patient graph analysis finds hospitals billing the same patients in suspicious patterns — coordinated fraud rings that are invisible at the individual claim level.",
  },
  {
    n: "4",
    emoji: "✅",
    title: "Reviewer decision",
    desc: "Flagged claims land in your queue with a plain-English explanation. You accept, reject, or escalate. Every decision is saved to the audit trail.",
  },
];

const STATS = [
  { val: "2,000", label: "Claims checked" },
  { val: "11.5%", label: "Fraud rate detected" },
  { val: "₹13.6L", label: "Money at risk" },
  { val: "100%", label: "AI precision" },
];

const TECH = ["Python", "PySpark", "Delta Lake", "LightGBM", "FastAPI", "React", "Ollama", "Redpanda", "SHAP"];

export default function Landing() {
  const navigate = useNavigate();
  const { user } = useAuth();

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", fontFamily: "var(--font)" }}>

      {/* nav */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 40px", borderBottom: "1px solid var(--hair)", background: "var(--surface)", position: "sticky", top: 0, zIndex: 30 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, background: "linear-gradient(135deg,var(--c1),var(--c2))", display: "grid", placeItems: "center", color: "#fff", fontWeight: 900, fontSize: 18 }}>M</div>
          <div>
            <div style={{ fontWeight: 800, fontSize: 15, color: "var(--ink)" }}>MediGuard AI</div>
            <div style={{ fontSize: 11, color: "var(--muted)" }}>Hospital bill fraud detection</div>
          </div>
        </div>
        <button
          onClick={() => navigate(user ? "/" : "/login")}
          style={{ background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", padding: "9px 22px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
        >
          {user ? "Go to dashboard →" : "Sign in →"}
        </button>
      </div>

      {/* hero */}
      <div style={{ textAlign: "center", padding: "72px 40px 56px", maxWidth: 700, margin: "0 auto" }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "var(--good-wash)", color: "var(--good)", fontSize: 12, fontWeight: 700, padding: "4px 14px", borderRadius: 99, marginBottom: 24 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--good)", display: "inline-block" }} />
          Live · 2,000 claims scored
        </div>
        <h1 style={{ fontSize: 38, fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.15, color: "var(--ink)", margin: "0 0 20px" }}>
          Hospital insurance fraud,<br />
          <span style={{ background: "linear-gradient(135deg,var(--c1),var(--c2))", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>
            caught before it costs you
          </span>
        </h1>
        <p style={{ fontSize: 16, color: "var(--muted)", lineHeight: 1.7, margin: "0 0 36px", maxWidth: 540, marginLeft: "auto", marginRight: "auto" }}>
          MediGuard AI checks every insurance claim automatically — overbilling, fake procedures, cost outliers, coordinated hospital rings — then puts the suspicious ones in front of you with a plain-English explanation so you can make the call.
        </p>
        <button
          onClick={() => navigate(user ? "/" : "/login")}
          style={{ background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", padding: "13px 32px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer", boxShadow: "0 8px 24px rgba(59,130,246,.25)" }}
        >
          {user ? "Go to dashboard" : "Sign in to the dashboard"} →
        </button>
        {!user && (
          <p style={{ marginTop: 12, fontSize: 12, color: "var(--faint)" }}>
            Demo: <code style={{ fontFamily: "var(--mono)", background: "var(--hair2)", padding: "1px 6px", borderRadius: 4 }}>admin / admin123</code>
          </p>
        )}
      </div>

      {/* stats bar */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", borderTop: "1px solid var(--hair)", borderBottom: "1px solid var(--hair)", background: "var(--surface)" }}>
        {STATS.map((s, i) => (
          <div key={i} style={{ padding: "24px 20px", textAlign: "center", borderRight: i < 3 ? "1px solid var(--hair)" : "none" }}>
            <div style={{ fontSize: 26, fontWeight: 800, fontFamily: "var(--mono)", color: "var(--a)", letterSpacing: "-.02em" }}>{s.val}</div>
            <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* how it works */}
      <div style={{ maxWidth: 960, margin: "0 auto", padding: "56px 40px" }}>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".1em", color: "var(--faint)", marginBottom: 24, textAlign: "center" }}>How it works</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 16 }}>
          {STEPS.map((s) => (
            <div key={s.n} style={{ background: "var(--surface)", border: "1px solid var(--hair)", borderRadius: "var(--r)", padding: "22px 24px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <div style={{ width: 30, height: 30, borderRadius: "50%", background: "var(--pill)", color: "var(--a)", fontSize: 13, fontWeight: 700, display: "grid", placeItems: "center", fontFamily: "var(--mono)" }}>{s.n}</div>
                <span style={{ fontSize: 22 }}>{s.emoji}</span>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{s.title}</span>
              </div>
              <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* what reviewers do */}
      <div style={{ background: "var(--surface)", borderTop: "1px solid var(--hair)", borderBottom: "1px solid var(--hair)" }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "56px 40px" }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".1em", color: "var(--faint)", marginBottom: 24, textAlign: "center" }}>What reviewers do in the dashboard</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
            {[
              { emoji: "📋", title: "Review the queue", desc: "See every flagged claim sorted by money at risk. Open any claim for the full evidence trail — score, SHAP drivers, line-by-line breakdown." },
              { emoji: "✍️", title: "Make decisions", desc: "Accept, reject, or escalate each claim. Add a note explaining your reasoning. Every decision is written to the audit log with your name and timestamp." },
              { emoji: "🔎", title: "Search and track", desc: "Look up any claim by ID or hospital code. See a personal log of every decision you've made, with summary stats and filters." },
            ].map((f, i) => (
              <div key={i} style={{ padding: "22px 24px", border: "1px solid var(--hair)", borderRadius: "var(--r)", background: "var(--bg)" }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>{f.emoji}</div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>{f.title}</div>
                <p style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.65, margin: 0 }}>{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* CTA */}
      <div style={{ textAlign: "center", padding: "64px 40px" }}>
        <h2 style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.015em", margin: "0 0 14px", color: "var(--ink)" }}>Ready to review?</h2>
        <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 28px" }}>Sign in and start working through the queue. The AI has already done the heavy lifting.</p>
        <button
          onClick={() => navigate(user ? "/" : "/login")}
          style={{ background: "linear-gradient(135deg,var(--c1),var(--c2))", color: "#fff", border: "none", padding: "13px 32px", borderRadius: "var(--r-sm)", fontFamily: "inherit", fontSize: 15, fontWeight: 700, cursor: "pointer" }}
        >
          {user ? "Go to dashboard" : "Sign in"} →
        </button>
      </div>

      {/* footer */}
      <div style={{ borderTop: "1px solid var(--hair)", padding: "20px 40px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <div style={{ fontSize: 12, color: "var(--faint)" }}>MediGuard AI · Hospital Bill Fraud Detection System</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {TECH.map((t) => (
            <span key={t} style={{ fontSize: 11, padding: "2px 10px", borderRadius: 99, background: "var(--hair2)", border: "1px solid var(--hair)", color: "var(--muted)" }}>{t}</span>
          ))}
        </div>
      </div>

    </div>
  );
}
