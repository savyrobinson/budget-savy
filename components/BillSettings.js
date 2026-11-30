"use client";
import { FREQS, suggestDueDay } from "@/lib/bills";
import { r2 } from "@/lib/budget";
import { todayStr } from "@/lib/budget";

// Extra settings for a bill: how often it's charged, due date, autopay, reminders,
// and for yearly / 6-month bills the full amount and what's already saved.
const ord = (n) => `${n}${[11, 12, 13].includes(n % 100) ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;

// "Usually charged around the 5th · Use it"
function Hint({ s, current, onUse }) {
  if (!s || s.day === current) return null;
  return (
    <span className="sm muted">Usually charged around the {ord(s.day)} (last {s.months} months).{" "}
      <button type="button" className="linkbtn" style={{ padding: 0 }} onClick={onUse}>Use the {ord(s.day)}</button></span>
  );
}

export default function BillSettings({ c, update, tx = [], cats = [] }) {
  const fund = c.freq && c.freq !== "monthly";
  const num = (v) => (v === "" || v == null ? null : Number(v));
  return (
    <div className="billset">
      <div className="field"><label>How often it&apos;s charged</label>
        <select value={c.freq || "monthly"} onChange={(e) => update(c, { freq: e.target.value })}>
          {FREQS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select></div>

      {fund ? (
        <>
          <div className="field"><label>Bill amount</label>
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" defaultValue={c.bill_amount ?? ""} placeholder="e.g. 1710"
              onBlur={(e) => num(e.target.value) !== num(c.bill_amount) && update(c, { bill_amount: num(e.target.value) })} /></div>
            <span className="sm muted">The full {c.freq === "yearly" ? "yearly" : "6-month"} bill.</span></div>
          <div className="field"><label>Next due date</label>
            <input type="date" min={todayStr()} defaultValue={c.due_date || ""} onBlur={(e) => e.target.value !== (c.due_date || "") && update(c, { due_date: e.target.value || null })} /></div>
          <div className="field"><label>Already saved for it</label>
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" defaultValue={c.fund_start || ""} placeholder="0"
              onBlur={(e) => (num(e.target.value) || 0) !== Number(c.fund_start || 0) && update(c, { fund_start: num(e.target.value) || 0 })} /></div>
            <span className="sm muted">Money you&apos;d already put aside before using the app.</span></div>
          <div className="field"><label>Day you set money aside each month</label>
            <input type="number" inputMode="numeric" min="1" max="31" placeholder="e.g. 1" defaultValue={c.due_day ?? ""}
              onBlur={(e) => num(e.target.value) !== num(c.due_day) && update(c, { due_day: num(e.target.value) ? Math.min(31, Math.max(1, num(e.target.value))) : null })} />
            <span className="sm muted">The monthly amount figures itself out: what&apos;s still needed ÷ months left. Put in less one month and later months go up; put in more and they go down.</span></div>
        </>
      ) : (c.parts || []).length ? null : (
        <div className="field"><label>Due day of the month</label>
          <input type="number" inputMode="numeric" min="1" max="31" placeholder="e.g. 1" defaultValue={c.due_day ?? ""} key={`dd${c.due_day}`}
            onBlur={(e) => num(e.target.value) !== num(c.due_day) && update(c, { due_day: num(e.target.value) ? Math.min(31, Math.max(1, num(e.target.value))) : null })} />
          <Hint s={suggestDueDay(tx, cats, c)} current={c.due_day} onUse={() => update(c, { due_day: suggestDueDay(tx, cats, c).day })} /></div>
      )}

      {!fund && <Parts c={c} update={update} num={num} tx={tx} cats={cats} />}

      {!fund && (
        <label className="toggle"><span>Autopay<small>Paid automatically. Reminders turn off (you can turn them back on).</small></span>
          <input type="checkbox" checked={!!c.autopay} onChange={(e) => update(c, e.target.checked ? { autopay: true, remind: false } : { autopay: false, remind: true })} /></label>
      )}
      <label className="toggle"><span>Reminder<small>{fund ? "When it's time to set money aside, and before the bill is due" : "A notification before it's due"}</small></span>
        <input type="checkbox" checked={!!c.remind} onChange={(e) => update(c, { remind: e.target.checked })} /></label>
      {c.remind && (
        <div className="field"><label>Remind me</label>
          <select value={c.remind_days ?? 3} onChange={(e) => update(c, { remind_days: Number(e.target.value) })}>
            {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d === 1 ? "The day before" : `${d} days before`}</option>)}
          </select></div>
      )}
    </div>
  );
}

// Several bills under one line (e.g. Utilities = Electric + Water + Garbage).
function Parts({ c, update, num, tx, cats }) {
  const parts = c.parts || [];
  const save = (next) => update(c, { parts: next, ...(next.length ? { budget: r2(next.reduce((s, p) => s + (Number(p.amount) || 0), 0)) } : {}) });
  const set = (id, patch) => save(parts.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const add = () => save([...parts, { id: Math.random().toString(36).slice(2, 10), name: parts.length ? "" : c.name, amount: parts.length ? 0 : Number(c.budget) || 0, due_day: parts.length ? null : c.due_day ?? null, match: "" }]);
  return (
    <div className="field">
      <label>Parts</label>
      {!parts.length && <span className="sm muted">Is this more than one bill, like electric, water and garbage? Add each one as a part with its own amount and due day. The total becomes this line&apos;s budget.</span>}
      {parts.map((p) => (
        <div className="part" key={p.id}>
          <div className="partrow">
            <input type="text" maxLength={24} placeholder="e.g. Electric" defaultValue={p.name} aria-label="Part name" onBlur={(e) => e.target.value !== p.name && set(p.id, { name: e.target.value.trim() })} />
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0" defaultValue={p.amount || ""} aria-label="Part amount"
              onBlur={(e) => (num(e.target.value) || 0) !== (Number(p.amount) || 0) && set(p.id, { amount: num(e.target.value) || 0 })} /></div>
          </div>
          <div className="partrow">
            <input type="number" inputMode="numeric" min="1" max="31" placeholder="Due day" defaultValue={p.due_day ?? ""} aria-label="Part due day" key={`pd${p.due_day}`}
              onBlur={(e) => num(e.target.value) !== num(p.due_day) && set(p.id, { due_day: num(e.target.value) ? Math.min(31, Math.max(1, num(e.target.value))) : null })} />
            <input type="text" maxLength={30} placeholder="Company name (e.g. PUD)" defaultValue={p.match || ""} aria-label="Company name to match"
              onBlur={(e) => e.target.value.trim() !== (p.match || "") && set(p.id, { match: e.target.value.trim() })} />
          </div>
          <Hint s={suggestDueDay(tx, cats, c, p.id)} current={p.due_day} onUse={() => set(p.id, { due_day: suggestDueDay(tx, cats, c, p.id).day })} />
          <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => save(parts.filter((x) => x.id !== p.id))}>Remove {p.name || "this part"}</button>
        </div>
      ))}
      <button type="button" className="mini" style={{ justifySelf: "start" }} onClick={add}>+ Add a part</button>
      {parts.length > 0 && <span className="sm muted">Company name: a word from how the charge shows up (like &quot;PUD&quot; or &quot;Waste&quot;), so charges sort themselves. Leave it blank and the app learns it the first time you pick the part.</span>}
    </div>
  );
}
