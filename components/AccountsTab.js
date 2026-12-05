"use client";
import { useEffect, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import { supabase } from "@/lib/supabaseBrowser";
import { money } from "@/lib/format";

const GROUPS = [
  ["Cash", (a) => a.type === "depository"],
  ["Credit cards", (a) => a.type === "credit"],
  ["Loans", (a) => a.type === "loan"],
  ["Other", (a) => !["depository", "credit", "loan"].includes(a.type)],
];

export default function AccountsTab({ accounts, api, load, flash, setError, plaidEnv }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [nick, setNick] = useState("");

  async function sync() {
    setBusy(true); setError("");
    try {
      const r = await api("/api/plaid/sync");
      flash(r.items ? `Synced · ${r.added} new` : "No accounts linked yet");
      await load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  }
  async function testPurchase() {
    setError("");
    flash("Sending in about 8 seconds. Go to your Home Screen now.");
    try { const r = await api("/api/test-purchase"); if (!r.sent) setError("The test purchase was added, but no notification went out. Turn on notifications in Settings first."); await load(); }
    catch (e) { setError(e.message); }
  }
  async function saveNick(a) {
    const { error } = await supabase.from("accounts").update({ nickname: nick.trim() || null }).eq("id", a.id);
    if (error) return setError(error.message);
    setEditing(null); load();
  }

  const cash = accounts.filter((a) => a.type === "depository").reduce((s, a) => s + (a.current_balance || 0), 0);
  const owed = accounts.filter((a) => a.type === "credit" || a.type === "loan").reduce((s, a) => s + (a.current_balance || 0), 0);

  return (
    <>
      <h1>Accounts</h1>
      <div className="btns">
        <LinkButton api={api} onLinked={async () => { flash("Account linked"); await load(); }} onError={setError} />
        <button className="btn" id="syncBtn" onClick={sync} disabled={busy}>{busy ? "Syncing…" : "Sync now"}</button>
      </div>

      {plaidEnv === "sandbox" && accounts.length > 0 && (
        <div className="card" id="sec-testnotif">
          <h2>Test a notification</h2>
          <span className="sm muted">Test mode only. Makes up a new purchase and sends its notification in about 8 seconds, so you can leave the app and watch it arrive.</span>
          <button className="btn" onClick={testPurchase}>Simulate a new purchase</button>
        </div>
      )}
      {accounts.length > 0 && (
        <div className="card sumrows" id="sec-totals">
          <div><span>Cash</span><b>{money(cash)}</b></div>
          <div><span>Owed on cards and loans</span><b>{money(owed)}</b></div>
        </div>
      )}

      {!accounts.length && <div className="card"><span className="sm muted">Nothing linked yet. Tap “Link an account” to start.</span></div>}
      {GROUPS.map(([label, f], gi) => {
        const list = accounts.filter(f);
        if (!list.length) return null;
        return (
          <section className="card" key={label} id={accounts.filter(f).length && GROUPS.findIndex(([, g]) => accounts.some(g)) === gi ? "sec-accounts" : undefined}>
            <h2>{label}</h2>
            <div className="list">
              {list.map((a) => editing === a.id ? (
                <div className="row" key={a.id}>
                  <input type="text" maxLength={30} value={nick} placeholder={a.name} onChange={(e) => setNick(e.target.value)} aria-label="Nickname" autoFocus style={{ gridColumn: "1/-1" }} />
                  <div className="sub btns" style={{ marginTop: 6 }}>
                    <button className="mini go" type="button" onClick={() => saveNick(a)}>Save nickname</button>
                    <button className="mini" type="button" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="row" key={a.id} onClick={() => { setEditing(a.id); setNick(a.nickname || ""); }}>
                  <div className="name">{a.nickname || a.name}</div>
                  <div className="amt">{money(a.current_balance)}</div>
                  <div className="sub">{a.institution_name ? `${a.institution_name} · ` : ""}••{a.mask}
                    {a.type === "credit" || a.type === "loan" ? " · owed" : a.available_balance != null ? ` · ${money(a.available_balance)} available` : ""}
                    {" · tap to rename"}</div>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

function LinkButton({ api, onLinked, onError }) {
  const [token, setToken] = useState(null);
  const [busy, setBusy] = useState(false);
  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (public_token, metadata) => {
      try { await api("/api/plaid/exchange", { public_token, institution: metadata.institution }); await onLinked(); }
      catch (e) { onError(e.message); }
      setToken(null);
    },
    onExit: () => setToken(null),
  });
  useEffect(() => { if (token && ready) open(); }, [token, ready, open]);
  async function start() {
    setBusy(true); onError("");
    try {
      const r = await api("/api/plaid/link-token");
      // Kept for a bank that signs you in on its own site and sends you back to /oauth.
      try { localStorage.setItem("bs-link-token", r.link_token); } catch (_) {}
      setToken(r.link_token);
    } catch (e) { onError(e.message); }
    setBusy(false);
  }
  return <button className="btn primary" id="linkBtn" onClick={start} disabled={busy}>{busy ? "Opening…" : "Link an account"}</button>;
}
