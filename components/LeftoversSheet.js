"use client";
import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { monthSummary, monthLabel, r2 } from "@/lib/budget";
import { rolloversFor } from "@/lib/goals";
import { isFundBill } from "@/lib/bills";
import { money } from "@/lib/format";

// Decide what to do with last month's leftovers: roll over into the same
// category this month, send to a savings goal or loan, or leave it.
export default function LeftoversSheet({ month, tx, cats, goals, moves, session, onClose, load, flash, setError }) {
  const S = useMemo(() => monthSummary(tx, cats, month, rolloversFor(moves, month)), [tx, cats, month, moves]);
  const rows = useMemo(() => [...S.groups.bills, ...S.groups.everyday]
    .filter((c) => !isFundBill(c) && c.left > 0.005), [S]);
  const [choice, setChoice] = useState(() => Object.fromEntries(rows.map((c) => [c.id, "rollover"])));
  const [busy, setBusy] = useState(false);
  const total = r2(rows.reduce((s, c) => s + c.left, 0));

  const options = [["rollover", "Roll over to this month"], ...goals.map((g) => [g.id, g.kind === "loan" ? `Pay toward ${g.name}` : `Save: ${g.name}`]), ["keep", "Leave it in checking"]];
  const setAll = (v) => setChoice(Object.fromEntries(rows.map((c) => [c.id, v])));

  async function save() {
    setBusy(true); setError("");
    // Replace earlier decisions for this month, except moves the bank already confirmed.
    const keep = moves.filter((m) => m.month === month && m.kind === "goal" && m.status === "done").map((m) => m.id);
    let del = supabase.from("money_moves").delete().eq("month", month).eq("user_id", session.user.id);
    if (keep.length) del = del.not("id", "in", `(${keep.join(",")})`);
    const { error: e1 } = await del;
    if (e1) { setBusy(false); return setError(e1.message); }

    const list = [], toGoal = {};
    for (const c of rows) {
      const v = choice[c.id];
      if (v === "rollover" || v === "keep") list.push({ user_id: session.user.id, month, category_id: c.id, amount: c.left, kind: v, status: "done" });
      else { (toGoal[v] ||= { amount: 0, detail: {} }); toGoal[v].amount = r2(toGoal[v].amount + c.left); toGoal[v].detail[c.id] = c.left; }
    }
    // One planned move per goal, so one bank transfer covers it.
    for (const [goal_id, g] of Object.entries(toGoal)) list.push({ user_id: session.user.id, month, amount: g.amount, kind: "goal", goal_id, detail: g.detail, status: "waiting" });
    const { error } = await supabase.from("money_moves").insert(list);
    setBusy(false);
    if (error) return setError(error.message);
    await load(); onClose();
    const n = Object.keys(toGoal).length;
    flash(n ? `Saved. Move the money and it'll be checked off when your bank shows it.` : "Leftovers saved");
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="loTitle">
        <div className="grab" />
        <div><h2 id="loTitle" style={{ fontSize: 22 }}>{monthLabel(month)} leftovers</h2>
          <span className="sm muted">{money(total)} left across {rows.length} categor{rows.length === 1 ? "y" : "ies"}.</span></div>

        <div className="field"><label htmlFor="loAll">Send everything to</label>
          <select id="loAll" defaultValue="" onChange={(e) => e.target.value && setAll(e.target.value)}>
            <option value="">Choose for each category below…</option>
            {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>

        <div className="list">
          {rows.map((c) => (
            <div className="lorow" key={c.id}>
              <div><b>{c.name}</b> <span className="num muted">{money(c.left)}</span></div>
              <select value={choice[c.id]} onChange={(e) => setChoice({ ...choice, [c.id]: e.target.value })} aria-label={`${c.name} leftover`}>
                {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          ))}
        </div>

        <span className="sm muted">
          Roll over adds the money to the same category this month only. Savings and loan choices become planned moves:
          the app can&apos;t move money, so you make the transfer and it&apos;s checked off when your bank shows it.
          {!goals.length && " Add a savings goal or loan on the Goals page to send money there."}
        </span>

        <div className="actions">
          <button className="btn" type="button" onClick={onClose}>Later</button>
          <button className="btn primary" type="button" onClick={save} disabled={busy || !rows.length}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </section>
    </>
  );
}
