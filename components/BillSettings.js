"use client";
import { FREQS } from "@/lib/bills";
import { todayStr } from "@/lib/budget";

// Extra settings for a bill: how often it's charged, due date, autopay, reminders,
// and for yearly / 6-month bills the full amount and what's already saved.
export default function BillSettings({ c, update }) {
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
      ) : (
        <div className="field"><label>Due day of the month</label>
          <input type="number" inputMode="numeric" min="1" max="31" placeholder="e.g. 1" defaultValue={c.due_day ?? ""}
            onBlur={(e) => num(e.target.value) !== num(c.due_day) && update(c, { due_day: num(e.target.value) ? Math.min(31, Math.max(1, num(e.target.value))) : null })} /></div>
      )}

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
