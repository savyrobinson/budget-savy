"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { daysWaiting } from "@/lib/goals";
import { money, shortDate } from "@/lib/format";
import { thisMonth } from "@/lib/budget";

// Planned money moves still waiting for the bank to show the transfer.
export default function MovesCard({ moves, goals, waitDays = 3, session, load, flash, setError }) {
  const [edit, setEdit] = useState(null);
  const [amt, setAmt] = useState("");
  const [goal, setGoal] = useState("");
  const waiting = moves.filter((m) => m.kind === "goal" && m.status === "waiting");
  if (!waiting.length) return null;
  const gName = (id) => goals.find((g) => g.id === id)?.name || "a goal";

  async function act(m, kind) {
    setError("");
    let r;
    if (kind === "wait") r = await supabase.from("money_moves").update({ decided_at: new Date().toISOString(), notified: false }).eq("id", m.id);
    if (kind === "done") r = await supabase.from("money_moves").update({ status: "done" }).eq("id", m.id);
    if (kind === "roll") {
      // Put the money back into the categories it came from, as this month's rollover.
      const detail = m.detail || {};
      const rows = Object.entries(detail).map(([category_id, amount]) => ({ user_id: session.user.id, month: m.month, category_id, amount, kind: "rollover", status: "done" }));
      if (rows.length) { r = await supabase.from("money_moves").insert(rows); if (r.error) return setError(r.error.message); }
      r = await supabase.from("money_moves").delete().eq("id", m.id);
    }
    if (kind === "save") {
      const a = Math.round(parseFloat(amt) * 100) / 100;
      if (!(a > 0)) return setError("Enter an amount");
      r = await supabase.from("money_moves").update({ amount: a, goal_id: goal || m.goal_id, decided_at: new Date().toISOString(), notified: false }).eq("id", m.id);
      setEdit(null);
    }
    if (r?.error) return setError(r.error.message);
    await load();
    flash({ wait: "Okay, waiting a few more days", done: "Marked as moved", roll: "Rolled over into this month instead", save: "Plan updated" }[kind]);
  }

  return (
    <section className="card" id="sec-moves">
      <h2>Planned money moves</h2>
      {waiting.map((m) => {
        const late = daysWaiting(m) >= waitDays;
        return (
          <div className={`move ${late ? "late" : ""}`} key={m.id}>
            <div className="top"><b>Move {money(m.amount)} to {gName(m.goal_id)}</b></div>
            <span className="sm muted">
              {late ? `Planned ${shortDate(m.decided_at.slice(0, 10))}. Your bank hasn't shown this transfer yet.`
                : `Waiting for the transfer. It's checked off when your bank shows it.${m.month < thisMonth() ? " (From last month's leftovers.)" : ""}`}
            </span>
            {edit === m.id ? (
              <div className="moveedit">
                <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Amount" /></div>
                <select value={goal} onChange={(e) => setGoal(e.target.value)} aria-label="Goal">
                  {goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
                <div className="btns"><button className="mini go" type="button" onClick={() => act(m, "save")}>Save</button><button className="mini" type="button" onClick={() => setEdit(null)}>Cancel</button></div>
              </div>
            ) : (
              <div className="btns">
                {late && <button className="mini" type="button" onClick={() => act(m, "wait")}>Keep waiting</button>}
                {late && m.detail && <button className="mini" type="button" onClick={() => act(m, "roll")}>Roll over instead</button>}
                <button className="mini" type="button" onClick={() => { setEdit(m.id); setAmt(String(m.amount)); setGoal(m.goal_id); }}>Edit plan</button>
                <button className="mini" type="button" onClick={() => act(m, "done")}>I moved it</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
