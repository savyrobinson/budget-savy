"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { supabase, supabaseReady } from "@/lib/supabaseBrowser";

const money = (n) =>
  (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });

const CHECK_LABELS = {
  supabaseUrl: "Supabase URL (NEXT_PUBLIC_SUPABASE_URL)",
  supabasePublicKey: "Supabase publishable key (NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)",
  supabaseSecretKey: "Supabase secret key (SUPABASE_SECRET_KEY)",
  database: "Database tables (run supabase/schema.sql in Supabase)",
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
  return <App session={session} plaidEnv={health.plaidEnv} />;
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

function App({ session, plaidEnv }) {
  const [accounts, setAccounts] = useState([]);
  const [tx, setTx] = useState([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const api = useCallback(async (path, body) => {
    const r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body || {}),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
    return j;
  }, [session]);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
    const [a, t] = await Promise.all([
      supabase.from("accounts").select("*").order("type"),
      supabase.from("transactions").select("*").gte("date", since).order("date", { ascending: false }).limit(300),
    ]);
    if (a.error || t.error) return setError((a.error || t.error).message);
    setAccounts(a.data); setTx(t.data);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function sync() {
    setBusy(true); setError(""); setStatus("Syncing…");
    try {
      const r = await api("/api/plaid/sync");
      setStatus(r.items ? `Synced. ${r.added} new, ${r.modified} updated.` : "No accounts linked yet.");
      await load();
    } catch (e) { setError(e.message); setStatus(""); }
    setBusy(false);
  }

  const toReview = tx.filter((t) => !t.reviewed).length;

  return (
    <main className="wrap">
      <div className="top">
        <div><h1>Budget Savy</h1><span className="sm muted">{session.user.email}</span></div>
        <button className="linkbtn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>

      {plaidEnv === "sandbox" && (
        <div className="banner">Test mode: this copy uses Plaid Sandbox, so all bank data is fake.
          When linking, pick any bank and sign in with <b>user_good</b> / <b>pass_good</b>.</div>
      )}

      <div className="btns">
        <LinkButton api={api} onLinked={async () => { setStatus("Account linked. Pulling transactions…"); await load(); }} onError={setError} />
        <button className="btn" onClick={sync} disabled={busy}>Sync now</button>
      </div>
      {status && <div className="sm muted">{status}</div>}
      {error && <div className="err">{error}</div>}

      <Accounts accounts={accounts} />
      <Transactions tx={tx} accounts={accounts} toReview={toReview} />
    </main>
  );
}

function LinkButton({ api, onLinked, onError }) {
  const [token, setToken] = useState(null);
  const [busy, setBusy] = useState(false);

  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (public_token, metadata) => {
      try {
        await api("/api/plaid/exchange", { public_token, institution: metadata.institution });
        await onLinked();
      } catch (e) { onError(e.message); }
      setToken(null);
    },
    onExit: () => setToken(null),
  });

  useEffect(() => { if (token && ready) open(); }, [token, ready, open]);

  async function start() {
    setBusy(true); onError("");
    try { const r = await api("/api/plaid/link-token"); setToken(r.link_token); }
    catch (e) { onError(e.message); }
    setBusy(false);
  }

  return <button className="btn primary" onClick={start} disabled={busy}>{busy ? "Opening…" : "Link an account"}</button>;
}

const GROUPS = [
  ["Cash", (a) => a.type === "depository"],
  ["Credit cards", (a) => a.type === "credit"],
  ["Loans", (a) => a.type === "loan"],
  ["Other", (a) => !["depository", "credit", "loan"].includes(a.type)],
];

function Accounts({ accounts }) {
  if (!accounts.length) return (
    <div className="card"><h2>Accounts</h2><span className="sm muted">Nothing linked yet. Tap “Link an account” to start.</span></div>
  );
  return (
    <div className="card">
      <h2>Accounts</h2>
      {GROUPS.map(([label, f]) => {
        const list = accounts.filter(f);
        if (!list.length) return null;
        return (
          <div key={label}>
            <div className="day">{label}</div>
            <div className="list">
              {list.map((a) => (
                <div className="row" key={a.id}>
                  <div className="name">{a.nickname || a.name}</div>
                  <div className="amt">{money(a.current_balance)}</div>
                  <div className="sub">{a.institution_name ? `${a.institution_name} · ` : ""}••{a.mask}
                    {a.type === "credit" || a.type === "loan" ? " · owed" : a.available_balance != null ? ` · ${money(a.available_balance)} available` : ""}</div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Transactions({ tx, accounts, toReview }) {
  const acctName = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, `${a.nickname || a.name} ••${a.mask}`])), [accounts]);
  const byDay = useMemo(() => {
    const m = {};
    tx.forEach((t) => (m[t.date] ||= []).push(t));
    return Object.entries(m);
  }, [tx]);
  return (
    <div className="card">
      <div className="top"><h2>Activity · last 60 days</h2>{tx.length > 0 && <span className="sm muted">{toReview} to review</span>}</div>
      {!tx.length && <span className="sm muted">No transactions yet. After linking, tap “Sync now” if nothing shows up within a minute.</span>}
      {byDay.map(([d, list]) => (
        <div key={d}>
          <div className="day">{new Date(d + "T12:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}</div>
          <div className="list">
            {list.map((t) => (
              <div className="row" key={t.id}>
                <div className="name">{t.merchant || t.description}</div>
                <div className={`amt ${t.amount < 0 ? "in" : ""}`}>{t.amount < 0 ? "+" : ""}{money(Math.abs(t.amount))}</div>
                <div className="sub">
                  {t.pending && <span className="tag">Pending</span>}
                  {t.plaid_category && <span className="tag">{t.plaid_category.replaceAll("_", " ").toLowerCase()}</span>}
                  {acctName[t.account_id] || t.paid_with || ""}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
