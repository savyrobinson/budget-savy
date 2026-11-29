"use client";
import { useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { findDuplicate, todayStr } from "@/lib/budget";
import { money, shortDate } from "@/lib/format";

const PAID_WITH = ["Cash", "Apple Cash", "Gift card", "Venmo balance", "Card I didn't link", "Other"];

// Add a purchase your linked accounts won't show (cash, Apple Cash, gift cards…),
// or fix one you added.
export default function AddSheet({ edit, tx, accounts, session, onClose, load, openTx, flash, setError }) {
  const known = PAID_WITH.slice(0, -1);
  const [amount, setAmount] = useState(edit ? String(edit.amount) : "");
  const [merchant, setMerchant] = useState(edit?.merchant || "");
  const [date, setDate] = useState(edit?.date || todayStr());
  const [paid, setPaid] = useState(edit ? (known.includes(edit.paid_with) ? edit.paid_with : "Other") : "Cash");
  const [other, setOther] = useState(edit && !known.includes(edit.paid_with) ? edit.paid_with || "" : "");
  const [busy, setBusy] = useState(false);

  const amt = Math.round(parseFloat(amount) * 100) / 100;
  const paidWith = paid === "Other" ? other.trim() : paid;
  const ok = amt > 0 && merchant.trim() && date && date <= todayStr() && paidWith;
  const dup = useMemo(() => findDuplicate(tx, { amount: amt, date, excludeId: edit?.id }), [tx, amt, date, edit]);
  const places = useMemo(() => [...new Set(tx.filter((t) => t.amount > 0).map((t) => t.merchant).filter(Boolean))].sort(), [tx]);
  const acct = dup && accounts.find((a) => a.id === dup.account_id);

  async function save() {
    if (!ok) return;
    setBusy(true);
    const row = { amount: amt, merchant: merchant.trim(), date, paid_with: paidWith };
    if (edit) {
      const { error } = await supabase.from("transactions").update(row).eq("id", edit.id);
      setBusy(false);
      if (error) return setError(error.message);
      await load(); onClose(); flash("Purchase updated");
      return;
    }
    const { data, error } = await supabase.from("transactions")
      .insert({ ...row, user_id: session.user.id, manual: true, reviewed: false, description: merchant.trim() })
      .select().single();
    setBusy(false);
    if (error) return setError(error.message);
    await load(); onClose(); openTx(data.id);
  }

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="addTitle">
        <div className="grab" />
        <div><h2 id="addTitle" style={{ fontSize: 22 }}>{edit ? "Edit purchase" : "Add a purchase"}</h2>
          <span className="sm muted">For anything your linked accounts won&apos;t show, like cash.</span></div>

        <div className="field"><label htmlFor="addAmt">Amount</label>
          <div className="moneyin"><span>$</span><input id="addAmt" type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00"
            value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></div></div>

        <div className="field"><label htmlFor="addWhere">Where</label>
          <input id="addWhere" type="text" maxLength={40} list="places" placeholder="e.g. Farmers market, food truck" autoComplete="off"
            value={merchant} onChange={(e) => setMerchant(e.target.value)} />
          <datalist id="places">{places.map((p) => <option key={p} value={p} />)}</datalist></div>

        <div className="field"><label htmlFor="addDate">Date</label>
          <input id="addDate" type="date" max={todayStr()} value={date} onChange={(e) => setDate(e.target.value)} /></div>

        <div className="field"><label>Paid with</label>
          <div className="chips">{PAID_WITH.map((p) => (
            <button key={p} type="button" className="chip" aria-pressed={paid === p} onClick={() => setPaid(p)}>{p}</button>
          ))}</div>
          {paid === "Other" && <input type="text" maxLength={30} placeholder="What did you pay with?" value={other} onChange={(e) => setOther(e.target.value)} aria-label="Other way you paid" />}
        </div>

        <div className="sm muted">Used Apple Pay with a linked card? It&apos;ll show up on its own, so you don&apos;t need to add it.</div>

        {dup && (
          <div className="dup">
            <b>Already added?</b> {acct ? `${acct.nickname || acct.name} ••${acct.mask}` : "A linked account"} shows {money(dup.amount)} at {dup.merchant} on {shortDate(dup.date)}.
            If that&apos;s the same purchase, you don&apos;t need to add it.
            <button type="button" className="mini" onClick={() => { onClose(); openTx(dup.id); }}>Open that purchase</button>
          </div>
        )}

        <div className="actions">
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="button" onClick={save} disabled={!ok || busy}>{edit ? "Save changes" : "Next: pick a category"}</button>
        </div>
      </section>
    </>
  );
}
