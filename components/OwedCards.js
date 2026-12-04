"use client";
import { useState } from "react";
import { openIous, workWaiting, daysSince, reminderText } from "@/lib/payback";
import { money, shortDate } from "@/lib/format";
import { r2 } from "@/lib/budget";

// "Owed to you": friends who owe you their share of a purchase.
export function OwedCard({ tx, saveTx, settings, flash, openTx }) {
  const list = openIous(tx);
  const [copied, setCopied] = useState(null);
  if (!list.length) return null;
  const days = settings.iou_days || 14;
  const total = r2(list.reduce((s, t) => s + Number(t.iou.amount), 0));
  async function act(t, kind) {
    if (kind === "copy") {
      try { await navigator.clipboard.writeText(reminderText(t)); setCopied(t.id); flash("Reminder copied. Paste it in a text."); }
      catch (_) { flash("Couldn't copy on this device"); }
      return;
    }
    await saveTx(t.id, { iou: { ...t.iou, status: kind === "cash" ? "paid" : "forgiven" } });
    flash(kind === "cash" ? `Marked paid by ${t.iou.who}` : `Covered. ${money(t.iou.amount)} now counts in ${"your budget"}`);
  }
  return (
    <section className="card" id="sec-owed">
      <div className="top"><h2>Owed to you</h2><span className="sm muted">{money(total)}</span></div>
      {list.map((t) => {
        const late = daysSince(t.iou.since || t.date) >= days;
        return (
          <div className={`move ${late ? "late" : ""}`} key={t.id}>
            <button type="button" className="linkrow" onClick={() => openTx(t.id)}>
              <b>{t.iou.who} owes {money(t.iou.amount)}</b>
              <span className="sm muted">{t.merchant} · {shortDate(t.date)}{late ? ` · ${daysSince(t.iou.since || t.date)} days` : ""}</span>
            </button>
            <span className="sm muted">When their Venmo or Zelle shows up, it&apos;s matched here and not counted as income.</span>
            <div className="btns">
              <button className="mini" type="button" onClick={() => act(t, "cash")}>Got it in cash</button>
              <button className="mini" type="button" onClick={() => act(t, "copy")}>{copied === t.id ? "Copied" : "Copy a reminder"}</button>
              <button className="mini" type="button" onClick={() => act(t, "forgive")}>I&apos;ll cover it</button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

// "Waiting on reimbursement": work expenses not paid back yet.
export function WorkCard({ tx, saveTx, settings, flash, openTx }) {
  const list = workWaiting(tx);
  if (!list.length) return null;
  const days = settings.work_days || 30;
  const total = r2(list.reduce((s, t) => s + t.amount, 0));
  return (
    <section className="card" id="sec-work">
      <div className="top"><h2>Waiting on reimbursement</h2><span className="sm muted">{money(total)}</span></div>
      {list.map((t) => {
        const late = daysSince(t.date) >= days;
        return (
          <div className={`move ${late ? "late" : ""}`} key={t.id}>
            <button type="button" className="linkrow" onClick={() => openTx(t.id)}>
              <b>{t.merchant || t.description} · {money(t.amount)}</b>
              <span className="sm muted">{shortDate(t.date)}{t.note ? ` · “${t.note}”` : ""}{late ? ` · ${daysSince(t.date)} days. Check with payroll?` : ""}</span>
            </button>
            <div className="btns">
              <button className="mini" type="button" onClick={async () => { await saveTx(t.id, { reimb_status: "paid" }); flash("Marked reimbursed"); }}>Got reimbursed</button>
            </div>
          </div>
        );
      })}
      <span className="sm muted">When a reimbursement or a bigger paycheck comes in, open it in Activity and pick which expenses it paid back.</span>
    </section>
  );
}
