"use client";
import { Fragment, useEffect, useState } from "react";
import { layoutOrder } from "@/lib/layout";
import { EditLayoutButton } from "./LayoutEditor";
import { usePlaidLink } from "react-plaid-link";
import { supabase } from "@/lib/supabaseBrowser";
import { money, shortDate } from "@/lib/format";
import { loanBalance, savingsBalance } from "@/lib/goals";
import { todayStr } from "@/lib/budget";

const GROUPS = [
  ["Cash", (a) => a.type === "depository"],
  ["Credit cards", (a) => a.type === "credit"],
  ["Loans", (a) => a.type === "loan"],
  ["Other", (a) => !["depository", "credit", "loan"].includes(a.type)],
];

export default function AccountsTab({ accounts, api, load, flash, setError, plaidEnv, goals = [], tx = [], moves = [], cats = [], manualAccounts = [], session, goGoals, settings = {}, setSettings }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [nick, setNick] = useState("");
  const [adding, setAdding] = useState(false);
  const [mEdit, setMEdit] = useState(null); // manual account being updated
  const [mBal, setMBal] = useState("");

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

  // Everything on one page: linked accounts, accounts you added by hand, and
  // loans you track in Goals without linking them.
  const loanGoals = goals.filter((g) => g.kind === "loan" && !g.account_id)
    .map((g) => ({ id: `goal-${g.id}`, src: "goal", name: g.name, type: "loan", current_balance: loanBalance(g, accounts, tx, moves, cats), g }));
  const manual = manualAccounts.map((m) => ({ id: `man-${m.id}`, src: "manual", name: m.name, type: m.type, current_balance: Number(m.balance), m }));
  const all = [...accounts, ...manual, ...loanGoals];
  const cash = all.filter((a) => a.type === "depository").reduce((s, a) => s + (Number(a.current_balance) || 0), 0);
  const owed = all.filter((a) => a.type === "credit" || a.type === "loan").reduce((s, a) => s + (Number(a.current_balance) || 0), 0);
  const inSavings = savingsBalance(accounts, manualAccounts);

  async function saveManual(m) {
    const b = Math.round(parseFloat(mBal) * 100) / 100;
    if (!Number.isFinite(b)) return setError("Enter the balance.");
    const { error } = await supabase.from("manual_accounts").update({ balance: b, updated_at: new Date().toISOString() }).eq("id", m.id);
    if (error) return setError(error.message);
    setMEdit(null); await load(); flash("Balance updated");
  }
  async function removeManual(m) {
    const { error } = await supabase.from("manual_accounts").delete().eq("id", m.id);
    if (error) return setError(error.message);
    setMEdit(null); await load(); flash(`${m.name} removed`);
  }

  return (
    <>
      <h1>Accounts</h1>
      <div className="btns">
        <LinkButton api={api} onLinked={async () => { flash("Account linked"); await load(); }} onError={setError} />
        <button className="btn" id="syncBtn" onClick={sync} disabled={busy}>{busy ? "Syncing…" : "Sync now"}</button>
        <button className="btn" id="addAcctBtn" onClick={() => setAdding(true)}>Add by hand</button>
      </div>
      {adding && <AddManual session={session} onClose={() => setAdding(false)} load={load} flash={flash} setError={setError} goGoals={goGoals} />}

      {plaidEnv === "sandbox" && accounts.length > 0 && (
        <div className="card" id="sec-testnotif">
          <h2>Test a notification</h2>
          <span className="sm muted">Test mode only. Makes up a new purchase and sends its notification in about 8 seconds, so you can leave the app and watch it arrive.</span>
          <button className="btn" onClick={testPurchase}>Simulate a new purchase</button>
        </div>
      )}
      {(() => {
        const blocks = { totals: <>
      {all.length > 0 && (
        <div className="card sumrows" id="sec-totals">
          <div><span>Cash</span><b>{money(cash)}</b></div>
          <div><span>Owed on cards and loans</span><b>{money(owed)}</b></div>
          {inSavings != null && <div><span>In savings</span><b>{money(inSavings)}</b></div>}
        </div>
      )}

      {all.length > 0 && <div className="card sumrows"><div><span>Cash minus what you owe</span><b className={cash - owed < 0 ? "neg" : ""}>{money(cash - owed)}</b></div></div>}
      {!all.length && <div className="card"><span className="sm muted">Nothing linked yet. Tap “Link an account” to start, or add one by hand.</span></div>}
        </> };
        // One block per account group
        const keyOf = { Cash: "cash", "Credit cards": "credit", Loans: "loans", Other: "other" };
        GROUPS.forEach(([label, f], gi) => { blocks[keyOf[label]] = (() => {
        const list = all.filter(f);
        if (!list.length) return null;
        return (
          <section className="card" key={label} id={accounts.filter(f).length && GROUPS.findIndex(([, g]) => accounts.some(g)) === gi ? "sec-accounts" : undefined}>
            <h2>{label}</h2>
            <div className="list">
              {list.map((a) => a.src === "goal" ? (
                <button type="button" className="row" key={a.id} onClick={goGoals}>
                  <div className="name">{a.name}</div>
                  <div className="amt">{money(a.current_balance)}</div>
                  <div className="sub">Entered by you · goes down with the payments in Goals · owed</div>
                </button>
              ) : a.src === "manual" ? (mEdit === a.m.id ? (
                <div className="row" key={a.id}>
                  <div className="name">{a.name}</div><div />
                  <div className="sub" style={{ display: "grid", gap: 8 }}>
                    <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" value={mBal} onChange={(e) => setMBal(e.target.value)} aria-label="Balance" autoFocus /></div>
                    <div className="btns"><button className="mini go" type="button" onClick={() => saveManual(a.m)}>Save balance</button>
                      <button className="mini" type="button" onClick={() => setMEdit(null)}>Cancel</button>
                      <button className="linkbtn" type="button" onClick={() => removeManual(a.m)}>Remove account</button></div>
                  </div>
                </div>
              ) : (
                <button type="button" className="row" key={a.id} onClick={() => { setMEdit(a.m.id); setMBal(String(a.m.balance)); }}>
                  <div className="name">{a.name}</div>
                  <div className="amt">{money(a.current_balance)}</div>
                  <div className="sub">Entered by you · updated {shortDate(a.m.updated_at.slice(0, 10))}{a.type === "credit" ? " · owed" : ""} · tap to update</div>
                </button>
              )) : editing === a.id ? (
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
      })(); });
        return layoutOrder(settings, "accounts").map((k) => <Fragment key={k}>{blocks[k]}</Fragment>);
      })()}
      <EditLayoutButton page="accounts" settings={settings} setSettings={setSettings} session={session} setError={setError} />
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

// Add an account without linking it: a loan goes to Goals (so payments lower it);
// anything else is just a name and a balance you update now and then.
function AddManual({ session, onClose, load, flash, setError, goGoals }) {
  const [type, setType] = useState("loan");
  const [name, setName] = useState("");
  const [bal, setBal] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    const b = Math.round(parseFloat(bal) * 100) / 100;
    if (!name.trim() || !Number.isFinite(b)) return setError("Enter a name and balance.");
    setBusy(true); setError("");
    const { error } = type === "loan"
      ? await supabase.from("goals").insert({ user_id: session.user.id, kind: "loan", name: name.trim(), balance: b, balance_date: todayStr() })
      : await supabase.from("manual_accounts").insert({ user_id: session.user.id, name: name.trim(), type, balance: b });
    setBusy(false);
    if (error) return setError(error.message.includes("manual_accounts") ? `${error.message}. Did you run supabase/updates/011-manual-accounts.sql?` : error.message);
    await load(); onClose();
    if (type === "loan") { flash("Loan added. Add its interest rate and payments in Goals."); goGoals?.(); } else flash(`${name.trim()} added`);
  }
  return (
    <div className="card">
      <h2>Add an account by hand</h2>
      <div className="chips">{[["loan", "Loan"], ["depository", "Checking or savings"], ["credit", "Credit card"], ["other", "Other"]].map(([k, l]) => (
        <button key={k} type="button" className="chip" aria-pressed={type === k} onClick={() => setType(k)}>{l}</button>))}</div>
      <input type="text" maxLength={40} placeholder={type === "loan" ? "e.g. Car loan" : "e.g. Credit union savings"} value={name} onChange={(e) => setName(e.target.value)} aria-label="Account name" />
      <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" placeholder={type === "loan" || type === "credit" ? "Amount owed" : "Balance"} value={bal} onChange={(e) => setBal(e.target.value)} aria-label="Balance" /></div>
      <span className="sm muted">{type === "loan" ? "Loans go in Goals too, so the payments you enter lower the balance and you get a payoff plan." : "You update the balance yourself. Tap it on this page any time."}</span>
      <div className="btns"><button className="btn primary" disabled={busy} onClick={save}>Add</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </div>
  );
}
