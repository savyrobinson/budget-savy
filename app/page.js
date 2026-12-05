"use client";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { supabase, supabaseReady } from "@/lib/supabaseBrowser";

const CHECK_LABELS = {
  supabaseUrl: "Supabase URL (NEXT_PUBLIC_SUPABASE_URL)",
  supabasePublicKey: "Supabase publishable key (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)",
  supabaseSecretKey: "Supabase secret key (SUPABASE_SECRET_KEY)",
  database: "Database tables (run supabase/schema.sql in Supabase)",
  categories: "Budget categories table (run supabase/updates/002-categories.sql in Supabase)",
  notifications: "Notifications tables (run supabase/updates/003-notifications.sql in Supabase)",
  goals: "Goals tables (run supabase/updates/006-goals.sql in Supabase)",
  extras: "Splits, receipts and rules (run supabase/updates/007-splits-receipts-rules.sql in Supabase)",
  payback: "Pay-me-back and work expenses (run supabase/updates/008-payback-work.sql in Supabase)",
  golive: "Real-account setup (run supabase/updates/009-go-live.sql in Supabase)",
  manual: "Accounts added by hand (run supabase/updates/011-manual-accounts.sql in Supabase)",
  layout: "Page layout (run supabase/updates/012-layout.sql in Supabase)",
  plaidKeys: "Plaid keys (PLAID_CLIENT_ID and PLAID_SECRET)",
  allowedEmails: "Your email (ALLOWED_EMAILS)",
};

export default function Home() {
  const [health, setHealth] = useState(null);
  const [session, setSession] = useState(null);
  const [loadingSession, setLoadingSession] = useState(true);

  useEffect(() => {
    fetch("/api/health").then((r) => r.json()).then(setHealth).catch(() => setHealth({ checks: {} }));
    if (!supabase) { setLoadingSession(false); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoadingSession(false); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!health || loadingSession) return <main className="wrap"><p className="muted">Loading…</p></main>;

  const missing = Object.entries(health.checks || {}).filter(([, ok]) => !ok);
  if (!supabaseReady || missing.length) return <SetupCheck health={health} />;
  if (!session) return <SignIn />;
  return <AppShell session={session} plaidEnv={health.plaidEnv} receiptScanning={health.receiptScanning} />;
}

function SetupCheck({ health }) {
  return (
    <main className="wrap">
      <h1>Budget Savy</h1>
      <div className="card">
        <h2>Almost there: setup check</h2>
        <p className="sm muted" style={{ margin: 0 }}>
          A few settings still need to be added in Vercel (Settings → Environment Variables), then redeploy.
        </p>
        {Object.entries(CHECK_LABELS).map(([k, label]) => {
          const ok = Boolean(health.checks?.[k]);
          return (
            <div className="check" key={k}>
              <span className={ok ? "ok" : "no"}>{ok ? "✓" : "✗"}</span>
              <span className="sm">{label}</span>
            </div>
          );
        })}
      </div>
    </main>
  );
}

function SignIn() {
  const [mode, setMode] = useState("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg("");
    const fn = mode === "in" ? supabase.auth.signInWithPassword : supabase.auth.signUp;
    const { data, error } = await fn.call(supabase.auth, {
      email, password,
      options: mode === "up" ? { emailRedirectTo: window.location.origin } : undefined,
    });
    setBusy(false);
    if (error) return setMsg(error.message);
    if (mode === "up" && !data.session) setMsg("Check your email and tap the link to confirm, then sign in here.");
  }

  return (
    <main className="wrap">
      <h1>Budget Savy</h1>
      <form className="card" onSubmit={submit}>
        <h2>{mode === "in" ? "Sign in" : "Create your login"}</h2>
        <div className="field"><label htmlFor="em">Email</label>
          <input id="em" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="field"><label htmlFor="pw">Password</label>
          <input id="pw" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} minLength={8}
            value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        {msg && <div className="sm">{msg}</div>}
        <button className="btn primary" disabled={busy}>{busy ? "One moment…" : mode === "in" ? "Sign in" : "Create login"}</button>
        <button type="button" className="linkbtn" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMsg(""); }}>
          {mode === "in" ? "First time? Create your login" : "Already have a login? Sign in"}
        </button>
      </form>
    </main>
  );
}
