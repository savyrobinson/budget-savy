"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { money } from "@/lib/format";

export function ReceiptSettings({ settings, setSettings, session, receiptScanning, setError, flash }) {
  async function save(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    const { error } = await supabase.from("user_settings").upsert({ user_id: session.user.id, ...patch }, { onConflict: "user_id" });
    if (error) setError(error.message);
  }
  const [rate, setRate] = useState(settings.tax_rate ?? "");
  return (
    <section className="card" id="sec-receipts">
      <h2>Receipts & sales tax</h2>
      <div className="field"><label htmlFor="stdRate">Standard sales tax rate (%)</label>
        <input id="stdRate" type="number" inputMode="decimal" step="0.01" min="0" max="20" placeholder="e.g. 8.1" value={rate}
          onChange={(e) => setRate(e.target.value)} onBlur={() => { const v = rate === "" ? null : Number(rate); if (v !== (settings.tax_rate ?? null)) { save({ tax_rate: v }); flash("Tax rate saved"); } }} />
        <span className="sm muted">Used when you mark split items as taxed. You can change it for one purchase (like when traveling).</span></div>
      {receiptScanning ? (
        <>
          <label className="toggle"><span>Receipt scanning<small>Reads items and prices from a photo. About 0.1¢ per scan from your Claude API credit.</small></span>
            <input type="checkbox" checked={settings.scan_enabled !== false} onChange={(e) => save({ scan_enabled: e.target.checked })} /></label>
          <span className="sm muted">{settings.scan_count ? `${settings.scan_count} scan${settings.scan_count === 1 ? "" : "s"} so far, about ${money(Number(settings.scan_spent || 0), 2)} total. ` : ""}Check your remaining credit at console.anthropic.com.</span>
        </>
      ) : (
        <span className="sm muted">Receipt scanning isn&apos;t set up. Receipt photos still save for free. To turn scanning on, add an ANTHROPIC_API_KEY in Vercel.</span>
      )}
    </section>
  );
}

export function RulesSettings({ rules, setRules, cats, setError, flash }) {
  if (!rules.length) return (
    <section className="card" id="sec-rules"><h2>Merchant rules</h2>
      <span className="sm muted">After you categorize a store, the app offers to always sort it that way. Your rules show up here.</span></section>
  );
  async function remove(r) {
    const { error } = await supabase.from("merchant_rules").delete().eq("id", r.id);
    if (error) return setError(error.message);
    setRules((l) => l.filter((x) => x.id !== r.id)); flash("Rule removed");
  }
  async function change(r, category_id) {
    const { error } = await supabase.from("merchant_rules").update({ category_id }).eq("id", r.id);
    if (error) return setError(error.message);
    setRules((l) => l.map((x) => (x.id === r.id ? { ...x, category_id } : x)));
  }
  return (
    <section className="card" id="sec-rules">
      <h2>Merchant rules</h2>
      {rules.map((r) => (
        <div className="lorow" key={r.id}>
          <div style={{ textTransform: "capitalize" }}><b>{r.merchant}</b></div>
          <div className="slrow">
            <select value={r.category_id} onChange={(e) => change(r, e.target.value)} aria-label={`${r.merchant} category`}>
              {cats.filter((c) => c.grp !== "income").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button type="button" className="linkbtn" onClick={() => remove(r)}>Remove</button>
          </div>
        </div>
      ))}
    </section>
  );
}

export function ReminderDays({ settings, setSettings, session, setError }) {
  async function save(patch) {
    setSettings((s) => ({ ...s, ...patch }));
    const { error } = await supabase.from("user_settings").upsert({ user_id: session.user.id, ...patch }, { onConflict: "user_id" });
    if (error) setError(error.message);
  }
  const sel = (k, def, opts, label, hint) => (
    <div className="field"><label htmlFor={k}>{label}</label>
      <select id={k} value={settings[k] ?? def} onChange={(e) => save({ [k]: Number(e.target.value) })}>
        {opts.map((d) => <option key={d} value={d}>After {d} days</option>)}
      </select><span className="sm muted">{hint}</span></div>
  );
  return (
    <section className="card" id="sec-remind">
      <h2>Money coming back to you</h2>
      {sel("iou_days", 14, [7, 10, 14, 21, 30], "Remind me when a friend hasn't paid me back", "One reminder, with a friendly text you can copy and send.")}
      {sel("work_days", 30, [14, 21, 30, 45, 60], "Remind me about unreimbursed work expenses", "A nudge to check with payroll.")}
    </section>
  );
}

// One-time step before linking real accounts.
export function StartFresh({ api, load, flash, setError, plaidEnv }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true); setError("");
    try { await api("/api/admin/clear-test-data", { confirm: text.trim().toUpperCase() }); await load(); flash("Test data cleared"); setOpen(false); setText(""); }
    catch (e) { setError(e.message); }
    setBusy(false);
  }
  return (
    <section className="card" id="sec-fresh">
      <h2>Start fresh with real accounts</h2>
      <span className="sm muted">Removes all bank data and connections (the fake test bank), leftover decisions, merchant rules and receipt photos.
        Keeps your categories and amounts, bills, goals and settings. Do this once, right before linking your real accounts.</span>
      {plaidEnv !== "sandbox" && <span className="sm warn">You&apos;re on real accounts now. This would also disconnect them.</span>}
      {!open ? <button type="button" className="btn" onClick={() => setOpen(true)}>Clear test data…</button> : (
        <div className="field"><label htmlFor="clearTxt">Type CLEAR to confirm</label>
          <input id="clearTxt" type="text" value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" />
          <div className="btns"><button type="button" className="btn primary" disabled={busy || text.trim().toUpperCase() !== "CLEAR"} onClick={go}>{busy ? "Clearing…" : "Clear test data"}</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setText(""); }}>Cancel</button></div>
        </div>
      )}
    </section>
  );
}
