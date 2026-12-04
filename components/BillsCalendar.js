"use client";
import { todayStr } from "@/lib/budget";
import { money, shortDate } from "@/lib/format";

// This month's calendar with a dot on each bill's due day
// (orange = still due, green = paid), and the next few bills underneath.
export default function BillsCalendar({ items, month }) {
  if (!items.length) return (
    <section className="card" id="sec-cal">
      <h2>Upcoming bills</h2>
      <span className="sm muted">Add due dates to your bills in Settings to see them here.</span>
    </section>
  );
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1).getDay();
  const days = new Date(y, m, 0).getDate();
  const today = todayStr();
  const byDay = {};
  items.forEach((i) => (byDay[Number(i.date.slice(8))] ||= []).push(i));
  const upcoming = items.filter((i) => !i.done).slice(0, 4);

  return (
    <section className="card" id="sec-cal">
      <div className="top"><h2>Upcoming bills</h2><span className="sm muted">{items.filter((i) => i.done).length} of {items.length} done</span></div>
      <div className="cal" aria-hidden="true">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div className="calh" key={i}>{d}</div>)}
        {Array.from({ length: first }, (_, i) => <div key={`b${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1, list = byDay[d] || [];
          const date = `${month}-${String(d).padStart(2, "0")}`;
          return (
            <div key={d} className={`cald ${date === today ? "today" : ""}`}>
              {d}
              {list.length > 0 && <i className={list.every((x) => x.done) ? "done" : "due"} />}
            </div>
          );
        })}
      </div>
      {upcoming.length ? (
        <div className="list">
          {upcoming.map((i) => (
            <div className="row" key={`${i.c.id}${i.kind}${i.part?.id || ""}`}>
              <div className="name">{i.kind === "set_aside" ? `Set aside: ${i.c.name}` : i.part ? `${i.part.name || "Part"} · ${i.c.name}` : i.c.name}</div>
              <div className="amt">{money(i.amount)}</div>
              <div className="sub">
                {i.date < today ? <span className="tag need">Past due date</span> : <span className="tag">{i.date === today ? "Today" : shortDate(i.date)}</span>}
                {i.kind === "bill" && i.c.autopay ? " Autopay" : i.c.remind ? ` Reminder ${i.c.remind_days ?? 3} day${(i.c.remind_days ?? 3) === 1 ? "" : "s"} before` : " No reminder"}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="sm muted">Everything due this month is done.</div>}
    </section>
  );
}
