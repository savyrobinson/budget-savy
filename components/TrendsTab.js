"use client";
import { useMemo, useState } from "react";
import { thisMonth, shiftMonth, monthLabel } from "@/lib/budget";
import { monthStats, recentMonths, monthReport, yearReport, yearToDate } from "@/lib/report";
import { money } from "@/lib/format";

const short = (k) => new Date(k + "-15").toLocaleDateString("en-US", { month: "short" });

export default function TrendsTab({ tx, cats, moves, view: view0 = "month", reportKey }) {
  const [view, setView] = useState(view0);
  return (
    <>
      <h1>Trends</h1>
      <div className="seg seg3" role="tablist">
        {[["month", "By month"], ["year", "This year"], ["reports", "Reports"]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}>{l}</button>
        ))}
      </div>
      {view === "month" && <ByMonth tx={tx} cats={cats} moves={moves} />}
      {view === "year" && <ThisYear tx={tx} cats={cats} moves={moves} />}
      {view === "reports" && <Reports tx={tx} cats={cats} moves={moves} initial={reportKey} />}
    </>
  );
}

// Earned vs. spent for each month (two-color bar chart). Tap a month for details.
function ByMonth({ tx, cats, moves }) {
  const keys = useMemo(() => recentMonths(tx, 12), [tx]);
  const stats = useMemo(() => keys.map((k) => monthStats(tx, cats, moves, k)), [keys, tx, cats, moves]);
  const [sel, setSel] = useState(keys[keys.length - 1]);
  const max = Math.max(1, ...stats.map((s) => Math.max(s.earned, s.spent)));
  const W = 340, H = 150, gw = W / stats.length, bw = Math.min(12, gw / 3);
  const cur = stats.find((s) => s.key === sel) || stats[stats.length - 1];
  const lines = cur ? [...cur.S.groups.bills, ...cur.S.groups.everyday].filter((c) => c.spent > 0 || c.budget > 0) : [];
  return (
    <>
      <section className="card" id="chartbox">
        <div className="legend"><span><i className="sw inc" />Earned</span><span><i className="sw spd" />Spent</span></div>
        <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label="Earned and spent by month">
          {stats.map((s, i) => {
            const x = i * gw + gw / 2, hi = (s.earned / max) * H, hs = (s.spent / max) * H;
            return (
              <g key={s.key} onClick={() => setSel(s.key)} style={{ cursor: "pointer" }}>
                <rect x={i * gw} y="0" width={gw} height={H + 18} fill={s.key === sel ? "var(--sunk)" : "transparent"} rx="6" />
                <rect className="inc" x={x - bw - 1} y={H - hi} width={bw} height={hi} rx="2"><title>{`${monthLabel(s.key)}: earned ${money(s.earned, 0)}`}</title></rect>
                <rect className="spd" x={x + 1} y={H - hs} width={bw} height={hs} rx="2"><title>{`${monthLabel(s.key)}: spent ${money(s.spent, 0)}`}</title></rect>
                <text x={x} y={H + 13} textAnchor="middle" className="axis">{short(s.key)}</text>
              </g>
            );
          })}
        </svg>
      </section>
      {cur && (
        <section className="card">
          <div className="top"><h2>{monthLabel(cur.key)}</h2><span className={`sm ${cur.kept < 0 ? "neg" : "muted"}`}>{cur.kept >= 0 ? `Kept ${money(cur.kept, 0)}` : `${money(-cur.kept, 0)} more out than in`}</span></div>
          <div className="sumrows"><div><span>Earned</span><b>{money(cur.earned)}</b></div><div><span>Spent</span><b>{money(cur.spent)}</b></div></div>
          <div className="list">
            {lines.map((c) => (
              <div className="row" key={c.id}>
                <div className="name">{c.name}</div>
                <div className={`amt ${c.spent > c.budget * 1.02 && c.budget > 0 ? "neg" : ""}`}>{money(c.spent)}</div>
                <div className="sub">of {money(c.budget, 0)}{c.spent > c.budget * 1.02 && c.budget > 0 ? ` · ${money(c.spent - c.budget, 0)} over` : ""}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ThisYear({ tx, cats, moves }) {
  const Y = useMemo(() => yearToDate(tx, cats, moves), [tx, cats, moves]);
  return (
    <>
      <section className="card">
        <h2>{Y.year} so far</h2>
        <div className="sumrows">
          <div><span>Pay</span><b>{money(Y.pay)}</b></div>
          {Y.bonus > 0 && <div><span>Includes bonuses & extras</span><b>{money(Y.bonus)}</b></div>}
          {Y.reimb > 0 && <div><span>Work reimbursements (not counted as pay)</span><b>{money(Y.reimb)}</b></div>}
          <div><span>Spent</span><b>{money(Y.spent)}</b></div>
          <div><span>{Y.kept >= 0 ? "Kept" : "More out than in"}</span><b className={Y.kept < 0 ? "neg" : ""}>{money(Math.abs(Y.kept))}</b></div>
        </div>
      </section>
      <section className="card">
        <h2>Where it went</h2>
        <div className="list">
          {Y.cats.map(({ c, spent }) => (
            <div className="row" key={c.id}>
              <div className="name">{c.name}</div><div className="amt">{money(spent, 0)}</div>
              <div className="sub catbar"><span className="bar sm" aria-hidden="true"><i style={{ width: `${(spent / (Y.cats[0]?.spent || 1)) * 100}%` }} /></span><span>{money(spent / Y.months.length, 0)}/mo</span></div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function Reports({ tx, cats, moves, initial }) {
  const keys = useMemo(() => recentMonths(tx, 12).reverse(), [tx]);
  const year = thisMonth().slice(0, 4);
  const [pick, setPick] = useState(initial || shiftMonth(thisMonth(), -1));
  const [all, setAll] = useState(false);
  const R = useMemo(() => (pick === "year" ? yearReport(tx, cats, moves, year) : monthReport(tx, cats, moves, pick)), [pick, tx, cats, moves, year]);
  return (
    <>
      <div className="field"><label htmlFor="rep">Report for</label>
        <select id="rep" data-report value={pick} onChange={(e) => { setPick(e.target.value); setAll(false); }}>
          <option value="year">All of {year} so far</option>
          {keys.map((k) => <option key={k} value={k}>{monthLabel(k)}{k === thisMonth() ? " (so far)" : ""}</option>)}
        </select></div>
      {!R ? <div className="card"><span className="sm muted">Not enough history yet.</span></div> : (
        <>
          <section className="card">
            <h2>{pick === "year" ? `${year}: ${R.months} month${R.months === 1 ? "" : "s"}` : monthLabel(pick)}</h2>
            <div className="sumrows"><div><span>Earned</span><b>{money(R.earned)}</b></div><div><span>Spent</span><b>{money(R.spent)}</b></div>
              <div><span>{R.kept >= 0 ? "Kept" : "More out than in"}</span><b className={R.kept < 0 ? "neg" : ""}>{money(Math.abs(R.kept))}</b></div></div>
          </section>
          {R.well.length > 0 && (
            <section className="card win2"><h2>What went well</h2><ul className="plain">{R.well.map((w, i) => <li key={i}>{w}</li>)}</ul></section>
          )}
          {R.cards.length ? (
            <section className="card">
              <div className="top"><h2>Things to work on</h2><span className="sm muted">Could save about {money(R.potential, 0)}/mo</span></div>
              {(all ? R.cards : R.cards.slice(0, 3)).map((x) => (
                <div className="wcard" key={x.c.id}>
                  <div className="top"><b>{x.c.name}</b><span className="neg num">{money(x.over, 0)} over{pick === "year" ? "/mo avg" : ""}</span></div>
                  {pick === "year" && <span className="sm muted">Over budget in {x.monthsOver} of {R.months} months ({money(x.total, 0)} total).</span>}
                  {x.note && <span className="sm">{x.note}</span>}
                  {x.ideas.length > 0 && <ul className="plain sm">{x.ideas.map((i, k) => <li key={k}>{i.text}: about {money(i.save, 0)}/mo</li>)}</ul>}
                  <span className="sm save">Up to {money(x.save, 0)}/mo · {money(x.save * 12, 0)}/yr</span>
                </div>
              ))}
              {R.cards.length > 3 && !all && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => setAll(true)}>Show {R.cards.length - 3} more area{R.cards.length - 3 === 1 ? "" : "s"}</button>}
            </section>
          ) : <div className="win">Every category stayed on budget{pick === "year" ? " this year" : " this month"}. Nice work.</div>}
          {R.check?.length > 0 && (
            <section className="card" id="sec-check"><h2>Budget check</h2>
              {R.check.map((x) => <div className="crow" key={x.c.id}><b>{x.c.name}</b><span className="sm">{x.text}</span></div>)}
            </section>
          )}
        </>
      )}
    </>
  );
}
