"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { GROUPS, TRANSFER, effectiveCategory } from "@/lib/budget";
import { money, dayLabel } from "@/lib/format";
import { isFundBill, fundRole } from "@/lib/bills";

// The purchase screen: pick a category, add a note, approve.
export default function TxSheet({ t, cats, accounts, saveTx, onClose, flash, openAdd, load, setError }) {
  const [sel, setSel] = useState(() => effectiveCategory(t, cats));
  const [note, setNote] = useState(t.note || "");
  const [delArmed, setDelArmed] = useState(false);
  const [role, setRole] = useState(() => fundRole(t));

  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  const cat = cats.find((c) => c.id === sel);
  const noteMissing = cat?.note_required && !note.trim();
  const acct = accounts.find((a) => a.id === t.account_id);
  const where = t.manual ? `${t.paid_with || "Cash"} · added by you` : acct ? `${acct.nickname || acct.name} ••${acct.mask}` : "";
  const isReturn = t.amount < 0 && cat?.grp !== "income" && sel !== TRANSFER;

  async function save() {
    await saveTx(t.id, { category: sel, note: note.trim() || null, reviewed: true, fund_role: isFundBill(cat) ? role : null });
    flash(sel === TRANSFER ? "Saved as a transfer" : `Saved to ${cat?.name}`);
    onClose();
  }
  async function del() {
    if (!delArmed) return setDelArmed(true);
    const { error } = await supabase.from("transactions").delete().eq("id", t.id);
    if (error) setError(error.message);
    onClose(); load(); flash("Purchase deleted");
  }

  const chip = (id, name) => (
    <button key={id} type="button" className="chip" aria-pressed={sel === id} onClick={() => setSel(id)}>{name}</button>
  );
  // Money coming in: show income first. Money going out: spending first.
  const order = t.amount < 0 ? ["income", "bills", "everyday"] : ["everyday", "bills", "income"];

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Purchase">
        <div className="grab" />
        <div>
          <div className="amtbig">{t.amount < 0 ? "+" : ""}{money(Math.abs(t.amount))}</div>
          <div className="muted">{isReturn ? "Return · " : ""}{t.merchant || t.description}</div>
          <div className="sm muted">{dayLabel(t.date)} · {where}{t.pending ? " · Pending" : ""}</div>
        </div>

        <div className="fieldlbl">{!t.reviewed && sel && !t.category ? "Category (suggested)" : isReturn ? "Which category gets this money back?" : "Category"}</div>
        <div className="chips">
          {order.map((g) => {
            const list = cats.filter((c) => c.grp === g);
            if (!list.length) return null;
            return [<div className="chiphdr" key={`h${g}`}>{GROUPS.find((x) => x.id === g).label}</div>, ...list.map((c) => chip(c.id, c.name))];
          })}
          <div className="chiphdr">Not spending</div>
          {chip(TRANSFER, "Transfer between my accounts")}
        </div>

        {isFundBill(cat) && (
          <div className="field">
            <div className="fieldlbl">{cat.name} is a {cat.freq === "yearly" ? "yearly" : "6-month"} bill. This is…</div>
            <div className="chips">
              <button type="button" className="chip" aria-pressed={role === "set_aside"} onClick={() => setRole("set_aside")}>Money I set aside for it</button>
              <button type="button" className="chip" aria-pressed={role === "bill_paid"} onClick={() => setRole("bill_paid")}>The bill itself</button>
            </div>
            <span className="sm muted">{role === "set_aside"
              ? "Goes into the savings fund and counts as this month's set-aside."
              : "Paid from the savings fund, so it won't count against this month (except any part the fund can't cover)."}</span>
          </div>
        )}

        <label className="fieldlbl" htmlFor="note">What was this for?</label>
        <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Groceries for the week, birthday gift for Mom" />
        {noteMissing && <div className="sm warn">{cat.name} purchases need a note so you know later what they were.</div>}

        {t.manual && (
          <div className="btns">
            <span className="tag">Added by you</span>
            <button className="mini" type="button" onClick={() => { onClose(); openAdd({ edit: t }); }}>Edit amount, place or date</button>
            <button className="linkbtn" type="button" onClick={del}>{delArmed ? "Tap again to delete" : "Delete"}</button>
          </div>
        )}

        <div className="actions">
          <button className="btn" type="button" onClick={onClose}>Later</button>
          <button className="btn primary" type="button" onClick={save} disabled={!sel || noteMissing}>{t.reviewed ? "Save" : "Save & approve"}</button>
        </div>
      </section>
    </>
  );
}
