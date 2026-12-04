"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { GROUPS, TRANSFER, SPLIT, effectiveCategory, r2 } from "@/lib/budget";
import { allocTax, buildSplits } from "@/lib/split";
import { shrink, uploadReceipt, receiptUrl } from "@/lib/receipt";
import SplitEditor from "./SplitEditor";
import { money, dayLabel } from "@/lib/format";
import { isFundBill, fundRole, hasParts, partOf } from "@/lib/bills";
import { supabase as sb } from "@/lib/supabaseBrowser";

// The purchase screen: pick a category, add a note, approve.
export default function TxSheet({ t, cats, accounts, saveTx, onClose, flash, openAdd, load, setError, setCats, goals = [], settings = {}, setSettings, session, api, offerRule, scanReady }) {
  const isSplit0 = effectiveCategory(t, cats) === SPLIT;
  // Main category: for a split, the one that got the rest (or the biggest share).
  const [sel, setSel] = useState(() => isSplit0 ? (t.lines?.main || [...t.splits].sort((a, b) => b.amount - a.amount)[0]?.category_id) : effectiveCategory(t, cats));
  const [split, setSplit] = useState(isSplit0);
  const [lines, setLines] = useState(() => (t.lines?.items || []));
  const [fromReceipt, setFromReceipt] = useState(!!t.lines?.receipt);
  const [rate, setRate] = useState(() => t.tax_rate ?? settings.tax_rate ?? null);
  const [makeStd, setMakeStd] = useState(false);
  const [photo, setPhoto] = useState(null);   // shown image (signed URL or just-taken photo)
  const [path, setPath] = useState(t.receipt_path || null);
  const [busy, setBusy] = useState("");
  const [scanNote, setScanNote] = useState("");
  const fileRef = useRef(null);
  const scanAfterPick = useRef(false);
  const [note, setNote] = useState(t.note || "");
  const [delArmed, setDelArmed] = useState(false);
  const [role, setRole] = useState(() => fundRole(t));
  const [goalId, setGoalId] = useState(t.goal_id || "");
  const [part, setPart] = useState(() => partOf(t, cats.find((c) => c.id === effectiveCategory(t, cats))));

  useEffect(() => { if (t.receipt_path) receiptUrl(t.receipt_path).then(setPhoto); }, [t.receipt_path]);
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
  const total = Math.abs(t.amount);
  const result = useMemo(() => split ? buildSplits(total, sel, lines.filter((l) => Number(l.price)), rate) : null, [split, total, sel, lines, rate]);
  const canSplit = sel !== TRANSFER && cat?.grp !== "income" && !isFundBill(cat);

  // Receipt photo: save it (always free); optionally scan it.
  async function onPhoto(file) {
    if (!file) return;
    setError(""); setBusy("Saving photo…");
    try {
      const { blob, base64, dataUrl } = await shrink(file);
      setPhoto(dataUrl);
      const p = await uploadReceipt(session.user.id, t.id, blob);
      setPath(p);
      await saveTx(t.id, { receipt_path: p });
      if (scanAfterPick.current) await scan(base64);
    } catch (e) { setError(e.message); }
    scanAfterPick.current = false; setBusy("");
  }
  async function scan(base64) {
    setBusy("Reading receipt…"); setScanNote("");
    try {
      const r = await api("/api/receipt/scan", { image: base64, total });
      if (!r.items?.length) throw new Error("Couldn't find any items on that receipt.");
      const items = allocTax(r.items, r.tax).map((i) => ({ ...i }));
      setLines(items); setSplit(true); setFromReceipt(true);
      // Main category = the one with the most money on the receipt.
      const by = {}; items.forEach((i) => { if (i.category_id) by[i.category_id] = (by[i.category_id] || 0) + i.price + i.tax; });
      const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (top) setSel(top);
      const sum = r2(items.reduce((s, i) => s + (Number(i.price) || 0) + (i.tax || 0), 0));
      setScanNote(Math.abs(sum - total) > 0.5
        ? `The receipt adds up to ${money(sum)}, but the charge was ${money(total)}. The difference goes to the main category. Check the items.`
        : `Read ${items.length} items. Check them, change any category, then save.`);
    } catch (e) { setError(e.message); }
    setBusy("");
  }

  async function save() {
    if (split) {
      if (result.error) return;
      if (result.splits.length < 2) { setSplit(false); }
      else {
        const usedRate = lines.some((l) => l.taxed && l.tax == null) ? rate : null;
        await saveTx(t.id, { category: SPLIT, splits: result.splits, lines: { items: lines.filter((l) => Number(l.price)), main: sel, receipt: fromReceipt },
          tax_rate: usedRate, note: note.trim() || null, reviewed: true, fund_role: null, bill_part: null, goal_id: null });
        if (makeStd && usedRate != null) {
          setSettings?.((x) => ({ ...x, tax_rate: usedRate }));
          await sb.from("user_settings").upsert({ user_id: session.user.id, tax_rate: usedRate }, { onConflict: "user_id" });
        }
        flash(`Split into ${result.splits.length} categories`);
        onClose(); return;
      }
    }
    const partId = hasParts(cat) ? part || partOf(t, cat) : null;
    await saveTx(t.id, { category: sel, note: note.trim() || null, reviewed: true, fund_role: isFundBill(cat) ? role : null, bill_part: partId, goal_id: sel === TRANSFER && goalId ? goalId : null, splits: null, lines: null });
    // Learn the company name for a part the first time you pick it.
    const p = partId && cat.parts.find((x) => x.id === partId);
    if (p && !p.match && (t.merchant || t.description)) {
      const parts = cat.parts.map((x) => (x.id === partId ? { ...x, match: (t.merchant || t.description).slice(0, 30) } : x));
      setCats?.((l) => l.map((x) => (x.id === cat.id ? { ...x, parts } : x)));
      await sb.from("categories").update({ parts }).eq("id", cat.id);
    }
    flash(sel === TRANSFER ? "Saved as a transfer" : `Saved to ${cat?.name}`);
    if (sel !== TRANSFER && t.amount > 0 && (t.merchant || "").trim()) offerRule?.(t.merchant, sel);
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
  const order = split ? ["everyday", "bills"] : t.amount < 0 ? ["income", "bills", "everyday"] : ["everyday", "bills", "income"];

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

        <div className="fieldlbl">{split ? "Main category (gets the rest)" : !t.reviewed && sel && !t.category ? "Category (suggested)" : isReturn ? "Which category gets this money back?" : "Category"}</div>
        <div className="chips">
          {order.map((g) => {
            const list = cats.filter((c) => c.grp === g);
            if (!list.length) return null;
            return [<div className="chiphdr" key={`h${g}`}>{GROUPS.find((x) => x.id === g).label}</div>, ...list.map((c) => chip(c.id, c.name))];
          })}
          {!split && <div className="chiphdr">Not spending</div>}
          {!split && chip(TRANSFER, "Transfer between my accounts")}
        </div>

        {canSplit && t.amount > 0 && (
          <div className="btns">
            {!split && <button type="button" className="mini" onClick={() => { setSplit(true); if (!lines.length) setLines([{ name: "", price: "", category_id: null, taxed: false }]); }}>Split across categories</button>}
            {split && <button type="button" className="mini" onClick={() => { setSplit(false); setFromReceipt(false); }}>Don&apos;t split</button>}
            {scanReady && <button type="button" className="mini" disabled={!!busy} onClick={() => { scanAfterPick.current = true; fileRef.current?.click(); }}>Scan receipt</button>}
          </div>
        )}
        {busy && <div className="reading"><i />{busy}</div>}
        {scanNote && <div className="sm muted">{scanNote}</div>}
        {split && <SplitEditor lines={lines} setLines={setLines} cats={cats} rate={rate} setRate={setRate} makeStd={makeStd} setMakeStd={setMakeStd}
          stdRate={settings.tax_rate ?? null} result={result} fromReceipt={fromReceipt} />}

        {sel === TRANSFER && goals.length > 0 && t.amount > 0 && (
          <div className="field">
            <div className="fieldlbl">Toward a goal?</div>
            <div className="chips">
              <button type="button" className="chip" aria-pressed={!goalId} onClick={() => setGoalId("")}>No</button>
              {goals.map((g) => <button key={g.id} type="button" className="chip" aria-pressed={goalId === g.id} onClick={() => setGoalId(g.id)}>{g.kind === "loan" ? `Extra payment: ${g.name}` : g.name}</button>)}
            </div>
          </div>
        )}

        {hasParts(cat) && (
          <div className="field">
            <div className="fieldlbl">Which {cat.name.toLowerCase()} bill?</div>
            <div className="chips">
              {cat.parts.map((p) => <button key={p.id} type="button" className="chip" aria-pressed={(part || partOf(t, cat)) === p.id} onClick={() => setPart(p.id)}>{p.name || "Part"}</button>)}
            </div>
          </div>
        )}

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

        <div className="receipt">
          {photo ? <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="Receipt" /></a> : null}
          <button type="button" className="mini" disabled={!!busy} onClick={() => { scanAfterPick.current = false; fileRef.current?.click(); }}>{path ? "Replace receipt photo" : "Add receipt photo"}</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        </div>

        {t.manual && (
          <div className="btns">
            <span className="tag">Added by you</span>
            <button className="mini" type="button" onClick={() => { onClose(); openAdd({ edit: t }); }}>Edit amount, place or date</button>
            <button className="linkbtn" type="button" onClick={del}>{delArmed ? "Tap again to delete" : "Delete"}</button>
          </div>
        )}

        <div className="actions">
          <button className="btn" type="button" onClick={onClose}>Later</button>
          <button className="btn primary" type="button" onClick={save} disabled={!!busy || noteMissing || (split ? !!result?.error : !sel)}>{t.reviewed ? "Save" : "Save & approve"}</button>
        </div>
      </section>
    </>
  );
}
