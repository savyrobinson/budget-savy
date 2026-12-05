"use client";
// Big banks send you here after you sign in on their site. This finishes
// connecting the account, then sends you back to the app.
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { supabase } from "@/lib/supabaseBrowser";

export default function OAuthReturn() {
  const [session, setSession] = useState(undefined);
  const [token, setToken] = useState(null);
  const [msg, setMsg] = useState("Finishing your bank connection…");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!supabase) return setMsg("The app isn't set up yet.");
    supabase.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    let t = null;
    try { t = localStorage.getItem("bs-link-token"); } catch (_) {}
    if (t) return setToken(t);
    // Opened in Safari instead of the app: get the connection from the server.
    fetch("/api/plaid/pending-link", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } })
      .then((r) => r.json()).then((j) => (j.link_token ? setToken(j.link_token) : setMsg(j.error || "Couldn't find that connection.")));
  }, [session]);

  const { open, ready } = usePlaidLink({
    token,
    receivedRedirectUri: typeof window !== "undefined" ? window.location.href : undefined,
    onSuccess: async (public_token, metadata) => {
      setMsg("Saving your account…");
      const r = await fetch("/api/plaid/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ public_token, institution: metadata.institution }),
      });
      try { localStorage.removeItem("bs-link-token"); } catch (_) {}
      if (!r.ok) { const j = await r.json().catch(() => ({})); return setMsg(j.error || "Something went wrong saving the account."); }
      setDone(true);
      setMsg(`${metadata.institution?.name || "Your bank"} is connected.`);
      setTimeout(() => window.location.replace("/?tab=accounts"), 1500);
    },
    onExit: (err) => { if (err) setMsg(err.display_message || err.error_message || "The bank connection didn't finish."); else window.location.replace("/?tab=accounts"); },
  });
  useEffect(() => { if (token && ready) open(); }, [token, ready, open]);

  return (
    <main className="wrap">
      <h1>Budget Savy</h1>
      <div className="card">
        <p style={{ margin: 0 }}>{msg}</p>
        {session === null && (
          <>
            <span className="sm muted">This opened outside the app, so sign in once here to finish.</span>
            <MiniSignIn />
          </>
        )}
        {done && <span className="sm muted">If this opened in Safari, you can close it and go back to the Budget Savy app.</span>}
      </div>
    </main>
  );
}

function MiniSignIn() {
  const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [err, setErr] = useState("");
  return (
    <form style={{ display: "grid", gap: 8 }} onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      const { error } = await supabase.auth.signInWithPassword({ email, password: pw });
      if (error) setErr(error.message);
    }}>
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      <input type="password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required />
      {err && <span className="err">{err}</span>}
      <button className="btn primary">Sign in and finish</button>
    </form>
  );
}
