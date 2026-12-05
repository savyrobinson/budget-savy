"use client";
import { useMemo, useState } from "react";
import { needsReview, effectiveCategory, suggestCategory, TRANSFER, SPLIT, WORK, REPAY, REIMB, todayStr } from "@/lib/budget";
import { money, dayLabel } from "@/lib/format";
import { isFundBill, fundRole } from "@/lib/bills";

export default function ActivityTab({ cats, tx, accounts, saveTx, openTx, openAdd, flash }) {
  const [q, setQ] = useState("");
  const [days, setDays] = useState(60);
  const catName = useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c.name])), [cats]);
  const acct = useMemo(() => Object.fromEntries(accounts.map((a) => [a.id, `${a.nickname || a.name} ••${a.mask}`])), [accounts]);
  const label = (id) => ({ [TRANSFER]: "Transfer", [WORK]: "Work expense", [REPAY]: "Paid back · not income", [REIMB]: "Work reimbursement · not income" }[id] || catName[id] || null);
  const where = (t) => (t.manual ? `Added by you · ${t.paid_with || "Cash"}` : acct[t.account_id] || "");

  const review = tx.filter((t) => needsReview(t, cats));
  const withSuggestion = review.filter((t) => suggestCategory(t, cats));

  async function approve(t) {
    const c = suggestCategory(t, cats);
    if (cats.find((x) => x.id === c)?.note_required && !t.note) return openTx(t.id);
    await saveTx(t.id, { category: c, reviewed: true });
    flash(`Approved · ${label(c)}`);
  }
  async function approveAll() {
    let n = 0;
    for (const t of withSuggestion) {
      const c = suggestCategory(t, cats);
      if (cats.find((x) => x.id === c)?.note_required && !t.note) continue;
      await saveTx(t.id, { category: c, reviewed: true }); n++;
    }
    flash(`Approved ${n}`);
  }

  const search = q.trim().toLowerCase();
  const matches = (t) => !search || [t.merchant, t.description, t.note, label(effectiveCategory(t, cats)), ...(t.splits || []).map((sp) => label(sp.category_id)), where(t), Math.abs(t.amount).toFixed(2)]
    .some((v) => v && String(v).toLowerCase().includes(search));
  const cutoff = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  // Searching looks through everything, including purchases still waiting for review.
  const history = tx.filter((t) => (search ? matches(t) : !needsReview(t, cats) && t.date >= cutoff));
  const byDay = {};
  history.forEach((t) => (byDay[t.date] ||= []).push(t));

  const row = (t) => {
    const c = effectiveCategory(t, cats);
    const xfer = c === TRANSFER;
    const plus = t.amount < 0;
    return (
      <button type="button" className={`row ${xfer ? "xfer" : ""}`} key={t.id} onClick={() => openTx(t.id)}>
        <div className="name">{xfer ? "⇄ " : ""}{t.merchant || t.description}</div>
        <div className={`amt ${plus && !xfer ? "in" : ""} ${xfer ? "muted" : ""}`}>{plus && !xfer ? "+" : ""}{money(Math.abs(t.amount))}</div>
        <div className="sub">
          {t.pending && <span className="tag">Pending</span>}
          {t.by_rule && <span className="tag">By your rule</span>}
          {t.work && <span className={`tag ${t.reimb_status === "paid" ? "good" : "need"}`}>{t.reimb_status === "paid" ? "Reimbursed" : "Waiting for reimbursement"}</span>}
          {t.iou && <span className={`tag ${t.iou.status === "waiting" ? "need" : ""}`}>{t.iou.status === "paid" ? `${t.iou.who} paid back ${money(t.iou.amount)}` : t.iou.status === "forgiven" ? "You covered it" : `${t.iou.who} owes ${money(t.iou.amount)}`}</span>}
          {(t.reimb_amount || t.bonus_amount) ? <span className="tag">{[t.reimb_amount && `${money(t.reimb_amount)} reimbursement`, t.bonus_amount && `${money(t.bonus_amount)} ${(t.extra_kind || "bonus").toLowerCase()}`].filter(Boolean).join(" · ")}</span> : null}
          {t.receipt_path && <span className="tag">Receipt</span>}
          {xfer ? <span className="tag">Transfer, not spending</span>
            : c === SPLIT ? t.splits.map((sp) => <span className="tag" key={sp.category_id}>{label(sp.category_id) || "?"} {money(sp.amount)}</span>)
            : c ? <span className="tag">{isFundBill(cats.find((x) => x.id === c)) ? (fundRole(t) === "set_aside" ? `Set aside: ${label(c)}` : fundRole(t) === "refund" ? `${label(c)} · refund` : `${label(c)} · paid from fund`) : label(c)}</span>
            : <span className="tag need">Needs category</span>}
          {plus && !xfer && !(isFundBill(cats.find((x) => x.id === c)) && fundRole(t) === "refund") && c !== REPAY && c !== REIMB && cats.find((x) => x.id === c)?.grp !== "income" && <span className="tag">Return</span>}
          {t.note && <span className="note">“{t.note}”</span>}
        </div>
        <div className="sub">{where(t)}</div>
      </button>
    );
  };

  return (
    <>
      <h1>Activity</h1>
      <div className="searchbar">
        <input type="search" placeholder="Search purchases, notes, categories" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search activity" />
        <button type="button" className="addbtn" onClick={() => openAdd({})}>+ Add</button>
      </div>

      {!search && (review.length ? (
        <section className="card" id="sec-review">
          <div className="top"><h2>To review</h2><span className="sm muted">{review.length} left</span></div>
          <div className="list">
            {review.map((t) => {
              const s = suggestCategory(t, cats);
              return (
                <div className="review" key={t.id}>
                  <button type="button" className="open" onClick={() => openTx(t.id)}>
                    <span className="name">{t.merchant || t.description} · <span className={t.amount < 0 ? "in" : ""}>{t.amount < 0 ? "+" : ""}{money(Math.abs(t.amount))}</span></span>
                    <span className="sub">{s ? <>Suggested: <b>{label(s)}</b></> : <span className="tag need">Needs category</span>} · {where(t)}{t.pending ? " · Pending" : ""}</span>
                  </button>
                  <div className="btns">
                    {s ? <><button className="mini" type="button" onClick={() => openTx(t.id)}>Edit</button>
                      <button className="mini go" type="button" onClick={() => approve(t)}>Approve</button></>
                      : <button className="mini go" type="button" onClick={() => openTx(t.id)}>Categorize</button>}
                  </div>
                </div>
              );
            })}
          </div>
          {withSuggestion.length > 1 && <button type="button" className="linkbtn" id="approveAll" style={{ justifySelf: "start" }} onClick={approveAll}>Approve all {withSuggestion.length} suggestions</button>}
        </section>
      ) : <div className="win">All caught up. Every purchase this month has been reviewed.</div>)}

      <section className="card" id="sec-history">
        <h2>{search ? `${history.length} result${history.length === 1 ? "" : "s"}` : "Reviewed"}</h2>
        {!history.length && <span className="sm muted">{search ? `Nothing matches “${q}”.` : "Nothing here yet."}</span>}
        {Object.entries(byDay).map(([d, list]) => (
          <div key={d}>
            <div className="day">{d === todayStr() ? "Today" : dayLabel(d)}</div>
            <div className="list">{list.map(row)}</div>
          </div>
        ))}
        {!search && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => setDays(days + 90)}>Show older</button>}
      </section>
    </>
  );
}
