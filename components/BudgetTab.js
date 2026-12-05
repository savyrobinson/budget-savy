"use client";
import { Fragment, useMemo, useState } from "react";
import { layoutOrder } from "@/lib/layout";
import { EditLayoutButton } from "./LayoutEditor";
import { monthSummary, thisMonth, shiftMonth, monthLabel, r2, todayStr } from "@/lib/budget";
import { money, shortDate } from "@/lib/format";
import { isFundBill, billsCalendar, dueDateIn } from "@/lib/bills";
import BillsCalendar from "./BillsCalendar";
import LeftoversSheet from "./LeftoversSheet";
import MovesCard from "./MovesCard";
import { OwedCard, WorkCard } from "./OwedCards";
import { rolloversFor } from "@/lib/goals";

export default function BudgetTab(props) {
  const { cats, tx, reviewCount, goActivity, openTx, moves, goals } = props;
  const [month, setMonth] = useState(thisMonth());
  const [open, setOpen] = useState(null);
  const [leftovers, setLeftovers] = useState(false);
  const [reportReady, setReportReady] = useState(() => {
    try { return localStorage.getItem("bs-report-seen") !== shiftMonth(thisMonth(), -1); } catch (_) { return false; }
  });
  const S = useMemo(() => monthSummary(tx, cats, month, rolloversFor(moves, month)), [tx, cats, month, moves]);
  // Last month's leftovers: ask once at the start of the month until decided.
  const prev = shiftMonth(thisMonth(), -1);
  const prevLeft = useMemo(() => {
    const P = monthSummary(tx, cats, prev, rolloversFor(moves, prev));
    return r2([...P.groups.bills, ...P.groups.everyday].filter((c) => !isFundBill(c) && c.left > 0.005).reduce((a, c) => a + c.left, 0));
  }, [tx, cats, moves, prev]);
  const decided = moves.some((m) => m.month === prev && (m.kind !== "goal" || m.detail));
  const isNow = month === thisMonth();
  const E = S.everyday;
  const paceTxt = !isNow ? null
    : E.budget === 0 ? null
    : Math.abs(E.pace) < E.budget * 0.03 ? "Right on pace for the month."
    : E.pace > 0 ? `${money(E.pace, 0)} ahead of pace. Slow down a little to stay on budget.`
    : `${money(-E.pace, 0)} under pace. Nice.`;

  const toggle = (id) => setOpen(open === id ? null : id);
  const txList = (list) => (
    <div className="drill">
      {list.length ? list.slice().sort((a, b) => b.date.localeCompare(a.date)).map((t) => (
        <button type="button" className="row" key={t.id} onClick={() => openTx(t.id)}>
          <div className="name">{t.merchant || t.description}</div>
          <div className={`amt ${t.amount < 0 ? "in" : ""}`}>{t.amount < 0 ? "+" : ""}{money(Math.abs(t.share ?? t.amount))}</div>
          <div className="sub">{shortDate(t.date)}{t.share != null ? ` · part of ${money(Math.abs(t.amount))}` : ""}{t.splitItems?.length ? ` · ${t.splitItems.join(", ")}` : t.note && (t.share == null || t.splitMain) ? ` · “${t.note}”` : ""}{t.pending ? " · Pending" : ""}</div>
        </button>
      )) : <div className="sub muted">Nothing yet this month.</div>}
    </div>
  );

  return (
    <>
      <div className="top">
        <h1>Budget</h1>
        <div className="monthnav">
          <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
          <span>{monthLabel(month)}</span>
          <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={isNow} aria-label="Next month">›</button>
        </div>
      </div>

      {(() => {
        const blocks = {
          summary: <>
      <div className="card hero">
        <span className="sm muted">Left for everyday spending</span>
        <div className={`total ${E.left < 0 ? "neg" : ""}`}>{E.left < 0 ? `${money(-E.left)} over` : money(E.left)}</div>
        <div className="bar" aria-hidden="true">
          <i style={{ width: `${Math.min(100, E.pctUsed * 100)}%` }} className={E.pace > E.budget * 0.03 && isNow ? "warn" : ""} />
          {isNow && <b style={{ left: `${S.elapsed * 100}%` }} />}
        </div>
        <span className="sm muted">{money(E.spent)} of {money(E.budget)} spent{paceTxt ? ` · ${paceTxt}` : ""}</span>
        <div className="sumrows">
          <div><span>Income</span><b>{money(S.income.received)} <small>of {money(S.income.expected, 0)}</small></b></div>
          <div><span>Bills paid</span><b>{S.bills.paidCount} of {S.bills.count} <small>· {money(S.bills.spent, 0)} of {money(S.bills.total, 0)}</small></b></div>
        </div>
      </div>
      </>,
          income: <>
      <section className="card" id="sec-income">
        <div className="top"><h2>Income</h2><span className="sm muted">{money(S.income.received)} of {money(S.income.expected)}</span></div>
        {S.groups.income.map((c) => (
          <div key={c.id}>
            <button type="button" className="row" onClick={() => toggle(c.id)} aria-expanded={open === c.id}>
              <div className="name">{c.name}</div>
              <div className="amt in">{money(c.spent)}</div>
              <div className="sub">{c.spent >= c.budget && c.budget > 0 ? "All in" : `${money(Math.max(0, r2(c.budget - c.spent)))} still expected`} · of {money(c.budget)}</div>
            </button>
            {open === c.id && txList(c.tx)}
          </div>
        ))}
      </section>
      </>,
          calendar: <>
      {isNow && <BillsCalendar items={billsCalendar(S.groups.bills, month)} month={month} />}
      </>,
          bills: <>
      <section className="card" id="sec-bills">
        <div className="top"><h2>Bills</h2><span className="sm muted">{S.bills.paidCount} of {S.bills.count} paid</span></div>
        {S.groups.bills.map((c) => {
          const paid = S.billsPaid(c);
          const fund = isFundBill(c) ? c.fund : null;
          const due = fund || c.partLines ? null : dueDateIn(month, c.due_day);
          const late = !paid && due && isNow && due < todayStr();
          return (
            <div key={c.id}>
              <button type="button" className="row" onClick={() => toggle(c.id)} aria-expanded={open === c.id}>
                <div className="name">{c.name}</div>
                <div className="amt">{money(c.budget)}</div>
                <div className="sub">
                  {fund ? (
                    <>
                      <span className={`tag ${paid ? "good" : fund.setAside > 0 ? "" : "need"}`}>
                        {paid ? "Set aside" : fund.setAside > 0 ? `${money(fund.setAside)} of ${money(c.budget)} set aside` : "Not set aside yet"}
                      </span>
                      {" "}Set aside toward the {money(fund.amount, 0)} bill{fund.due ? ` due ${shortDate(fund.due)}` : ""}
                    </>
                  ) : c.budget === 0 && c.spent === 0 ? <span className="tag">Nothing budgeted</span> : (
                    <>
                      <span className={`tag ${paid ? "good" : late ? "need" : c.spent > 0 ? "" : "need"}`}>
                        {paid ? "Paid" : c.spent > 0 ? `${money(c.spent)} paid so far` : late ? "Past due date" : "Not paid yet"}
                      </span>
                      {c.partLines ? c.partLines.map((p) => (
                        <span key={p.id} className="partst"> {p.paid ? "✓" : "○"} {p.name || "Part"}{!p.paid && p.date ? ` ${shortDate(p.date)}` : ""}</span>
                      )) : due && !paid ? ` Due ${shortDate(due)}` : ""}{c.autopay ? " · Autopay" : ""}
                      {paid && c.spent > c.budget * 1.05 ? ` · ${money(c.spent)} this month` : ""}
                    </>
                  )}
                </div>
              </button>
              {open === c.id && txList(c.tx)}
            </div>
          );
        })}
      </section>
      </>,
          funds: <>
      {S.groups.bills.some(isFundBill) && (
        <section className="card" id="sec-funds">
          <h2>Bill savings funds</h2>
          {S.groups.bills.filter(isFundBill).map((c) => {
            const f = c.fund;
            const pct = f.amount ? Math.min(1, f.saved / f.amount) : 0;
            return (
              <div className="fund" key={c.id}>
                <div className="top"><b>{c.name}</b><span className="num">{money(f.saved)} <small className="muted">of {money(f.amount, 0)}</small></span></div>
                <span className="bar sm" aria-hidden="true" style={{ display: "block" }}><i style={{ width: `${pct * 100}%` }} /></span>
                <span className="sm muted">
                  {f.ready ? `Ready for the bill${f.due ? ` due ${shortDate(f.due)}` : ""}.`
                    : `${money(c.budget)}/mo to be ready by ${f.due ? shortDate(f.due) : "the due date"} (${f.monthsLeft} month${f.monthsLeft === 1 ? "" : "s"} left).`}
                  {f.shortfall > 0 ? ` The fund was ${money(f.shortfall)} short, so that part counts this month.` : ""}
                </span>
              </div>
            );
          })}
          <span className="sm muted">To set money aside, move it to savings, then open that transfer in Activity and pick the bill.</span>
        </section>
      )}
      </>,
          everyday: <>
      <section className="card" id="sec-everyday">
        <div className="top"><h2>Everyday spending</h2><span className="sm muted">{money(E.spent)} of {money(E.budget)}</span></div>
        {S.groups.everyday.map((c) => {
          const pct = c.budget ? c.spent / c.budget : c.spent > 0 ? 1 : 0;
          const over = c.spent > c.budget;
          const ahead = isNow && c.budget > 0 && c.spent > c.budget * S.elapsed * 1.1;
          return (
            <div key={c.id}>
              <button type="button" className="row" onClick={() => toggle(c.id)} aria-expanded={open === c.id}>
                <div className="name">{c.name}</div>
                <div className={`amt ${over ? "neg" : ""}`}>{over ? `${money(-c.left)} over` : `${money(c.left)} left`}</div>
                <div className="sub catbar">
                  <span className="bar sm" aria-hidden="true"><i style={{ width: `${Math.min(100, pct * 100)}%` }} className={over ? "bad" : ahead ? "warn" : ""} />{isNow && <b style={{ left: `${S.elapsed * 100}%` }} />}</span>
                  <span>{money(c.spent)} of {money(c.budget, 0)}{c.rollover ? ` · +${money(c.rollover, 0)} rolled over` : ""}</span>
                </div>
              </button>
              {open === c.id && txList(c.tx)}
            </div>
          );
        })}
        {S.uncategorized > 0 && (
          <div>
            <button type="button" className="row" onClick={() => toggle("none")} aria-expanded={open === "none"}>
              <div className="name">Needs a category</div>
              <div className="amt">{money(S.uncategorized)}</div>
              <div className="sub">Counted in everyday spending until you pick a category</div>
            </button>
            {open === "none" && txList(S.uncategorizedTx)}
          </div>
        )}
      </section>
      </>,
        };
        const notices = <>
      {isNow && !decided && prevLeft > 0 && (
        <button type="button" className="alert" id="leftoversAlert" onClick={() => setLeftovers(true)}>
          <b>{monthLabel(prev).split(" ")[0]} leftovers: {money(prevLeft)}</b><span>Roll it over, save it, or put it toward a loan →</span>
        </button>
      )}
      {isNow && reportReady && tx.some((t) => t.date.startsWith(prev)) && (
        <button type="button" className="alert" id="reportAlert" onClick={() => { try { localStorage.setItem("bs-report-seen", prev); } catch (_) {} setReportReady(false); props.goReport?.(prev); }}>
          <b>Your {monthLabel(prev).split(" ")[0]} report is ready</b><span>What went well, what went over, and ideas to save →</span>
        </button>
      )}
      {isNow && <MovesCard {...props} />}
      {isNow && <OwedCard {...props} />}
      {isNow && <WorkCard {...props} />}

      {isNow && reviewCount > 0 && (
        <button type="button" className="alert" id="reviewAlert" onClick={goActivity}>
          <b>{reviewCount} purchase{reviewCount === 1 ? "" : "s"} to review</b><span>Approve or pick a category →</span>
        </button>
      )}
      </>;
        const order = layoutOrder(props.settings, "budget");
        // Notices sit right under the summary, or at the top if the summary moved.
        return order[0] === "summary"
          ? <>{blocks.summary}{notices}{order.slice(1).map((k) => <Fragment key={k}>{blocks[k]}</Fragment>)}</>
          : <>{notices}{order.map((k) => <Fragment key={k}>{blocks[k]}</Fragment>)}</>;
      })()}

      {isNow && decided && (
        <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => setLeftovers(true)}>Change {monthLabel(prev).split(" ")[0]} leftovers</button>
      )}
      <EditLayoutButton page="budget" {...props} />
      {leftovers && <LeftoversSheet {...props} month={prev} onClose={() => setLeftovers(false)} />}
    </>
  );
}
