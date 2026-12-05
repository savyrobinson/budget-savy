"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { GROUPS, TYPES, r2, monthSummary, thisMonth } from "@/lib/budget";
import { isFundBill, hasParts } from "@/lib/bills";
import { money } from "@/lib/format";
import { NotificationSettings, LockSetting } from "./AlertSettings";
import BillSettings from "./BillSettings";
import { ReceiptSettings, RulesSettings, ReminderDays, StartFresh } from "./ExtrasSettings";
import { LayoutSettings } from "./LayoutEditor";

const STABS = [["budget", "Budget"], ["layout", "Layout"], ["alerts", "Alerts"], ["rules", "Rules"], ["more", "More"]];

export default function SettingsTab(props) {
  const { cats, setCats, load, session, flash, setError, api, tx } = props;
  const [open, setOpen] = useState(null);
  const [del, setDel] = useState(null);
  const [stab, setStab] = useState(() => { try { return sessionStorage.getItem("bs-settings-tab") || "budget"; } catch (_) { return "budget"; } });
  const pick = (k) => { setStab(k); try { sessionStorage.setItem("bs-settings-tab", k); } catch (_) {} window.scrollTo(0, 0); };

  async function update(c, patch) {
    setCats((list) => list.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
    const { error } = await supabase.from("categories").update(patch).eq("id", c.id);
    if (error) { setError(error.message); load(); }
  }
  async function add(grp) {
    const sort = Math.max(0, ...cats.map((c) => c.sort)) + 1;
    const { data, error } = await supabase.from("categories")
      .insert({ user_id: session.user.id, name: "New category", grp, type: grp === "income" ? "income" : "other", budget: 0, sort })
      .select().single();
    if (error) return setError(error.message);
    setCats((l) => [...l, data]); setOpen(data.id);
  }
  async function remove(c) {
    if (del !== c.id) return setDel(c.id);
    const { error } = await supabase.from("categories").delete().eq("id", c.id);
    if (error) return setError(error.message);
    setDel(null); setOpen(null); load(); flash(`${c.name} deleted`);
  }

  // This month's amounts (yearly bills count as their monthly set-aside)
  const S = monthSummary(tx, cats, thisMonth());
  const monthly = Object.fromEntries(Object.values(S.groups).flat().map((c) => [c.id, c.budget]));
  const total = (g) => r2(S.groups[g].reduce((s, c) => s + Number(c.budget || 0), 0));
  const leftover = r2(total("income") - total("bills") - total("everyday"));

  return (
    <>
      <div className="settop">
        <h1>Settings</h1>
        <button type="button" className="btn primary donebtn" onClick={props.closeSettings}>Done</button>
      </div>
      <div className="settabs" role="tablist">
        {STABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={stab === k} onClick={() => pick(k)}>{l}</button>)}
      </div>

      {stab === "alerts" && <>
        <NotificationSettings api={api} session={session} flash={flash} setError={setError} />
        <ReminderDays {...props} />
      </>}
      {stab === "layout" && <LayoutSettings settings={props.settings} setSettings={props.setSettings} session={session} setError={setError} />}
      {stab === "rules" && <RulesSettings {...props} />}
      {stab === "more" && <>
        <LockSetting session={session} flash={flash} setError={setError} />
        <ReceiptSettings {...props} />
        <StartFresh {...props} />
        <section className="card">
          <h2>Account</h2>
          <span className="sm muted">Signed in as {session.user.email}</span>
          <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </section>
      </>}

      {stab === "budget" && <>
      <div className="card sumrows" id="sec-budget">
        <div><span>Income</span><b>{money(total("income"))}</b></div>
        <div><span>Bills</span><b>{money(total("bills"))}</b></div>
        <div><span>Everyday spending</span><b>{money(total("everyday"))}</b></div>
        <div><span>Planned leftover</span><b className={leftover < 0 ? "neg" : ""}>{money(leftover)}</b></div>
      </div>

      {GROUPS.map((g) => (
        <section className="card" key={g.id}>
          <h2>{g.label}</h2>
          <div className="list">
            {cats.filter((c) => c.grp === g.id).map((c) => (
              <div key={c.id}>
                <button type="button" className="row" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                  <div className="name">{c.name}</div>
                  <div className="amt">{money(monthly[c.id] ?? Number(c.budget))}{isFundBill(c) ? <small className="muted">/mo</small> : ""}</div>
                  <div className="sub">{isFundBill(c) ? `Set aside toward ${money(Number(c.bill_amount || 0), 0)} ${c.freq === "yearly" ? "yearly" : "6-month"} bill` : hasParts(c) ? c.parts.map((p) => p.name || "Part").join(" + ") : TYPES.find(([k]) => k === c.type)?.[1]}{c.note_required ? " · note required" : ""}</div>
                </button>
                {open === c.id && (
                  <div className="catedit">
                    <div className="field"><label>Name</label>
                      <input type="text" maxLength={30} defaultValue={c.name} onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && update(c, { name: e.target.value.trim() })} /></div>
                    {!isFundBill(c) && !hasParts(c) && <div className="field"><label>Monthly amount</label>
                      <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" defaultValue={c.budget}
                        onBlur={(e) => Number(e.target.value) !== Number(c.budget) && update(c, { budget: Number(e.target.value) || 0 })} /></div></div>}
                    <div className="field"><label>Section</label>
                      <select value={c.grp} onChange={(e) => update(c, { grp: e.target.value })}>
                        {GROUPS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select></div>
                    <div className="field"><label>Kind of spending</label>
                      <select value={c.type} onChange={(e) => update(c, { type: e.target.value })}>
                        {TYPES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <span className="sm muted">Used to guess the category for new purchases.</span></div>
                    {c.grp === "bills" && <BillSettings c={c} update={update} tx={tx} cats={cats} />}
                    <label className="checkrow"><input type="checkbox" checked={c.note_required} onChange={(e) => update(c, { note_required: e.target.checked })} /> Require a note</label>
                    <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => remove(c)}>
                      {del === c.id ? "Tap again to delete. Its purchases will need a new category." : "Delete category"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => add(g.id)}>+ Add a category</button>
        </section>
      ))}
      </>}
    </>
  );
}
