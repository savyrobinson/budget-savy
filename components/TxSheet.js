"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabaseBrowser";
import { GROUPS, TRANSFER, SPLIT, REPAY, REIMB, effectiveCategory, suggestCategory, r2, todayStr } from "@/lib/budget";
import { openIous, workWaiting, usualPaycheck, repayPatches } from "@/lib/payback";
import { OweBox, WorkBox, IncomingKind, PickIou, PickWork, PayExtras } from "./TxExtras";
import { allocTax, buildSplits } from "@/lib/split";
import { shrink, uploadReceipt, receiptUrl } from "@/lib/receipt";
import SplitEditor from "./SplitEditor";
import { money, dayLabel } from "@/lib/format";
import { isFundBill, fundRole, hasParts, partOf } from "@/lib/bills";
import { supabase as sb } from "@/lib/supabaseBrowser";

// The purchase screen: pick a category, add a note, approve.
export default function TxSheet({ t, tx = [], cats, accounts, saveTx, onClose, flash, openAdd, load, setError, setCats, goals = [], settings = {}, setSettings, session, api, offerRule, scanReady, onHelp }) {
  const isSplit0 = effectiveCategory(t, cats) === SPLIT;
  const draft = !isSplit0 && t.lines?.receipt && t.lines.items?.length > 0; // a scan you didn't save yet
  // Main category: for a split, the one that got the rest (or the biggest share).
  const [sel, setSel] = useState(() => draft && t.lines.main ? t.lines.main : isSplit0 ? (t.lines?.main || [...t.splits].sort((a, b) => b.amount - a.amount)[0]?.category_id)
    : t.work || t.category === REPAY || t.category === REIMB ? suggestCategory({ ...t, category: null }, cats) : effectiveCategory(t, cats));
  // Someone paying me back / work expense (money going out)
  const [owe, setOwe] = useState(!!t.iou && t.iou.status !== "forgiven");
  const [who, setWho] = useState(t.iou?.who || "");
  const [oweAmt, setOweAmt] = useState(t.iou?.amount != null ? String(t.iou.amount) : "");
  const [work, setWork] = useState(!!t.work);
  // Money coming in: income/refund, a payback, or a work reimbursement
  const ious = useMemo(() => openIous(tx).concat(t.category === REPAY ? tx.filter((x) => x.id === t.repay_for) : []), [tx, t]);
  const waitingWork = useMemo(() => workWaiting(tx).concat(tx.filter((x) => x.work && x.reimbursed_by === t.id && x.reimb_status === "paid")), [tx, t]);
  const [inKind, setInKind] = useState(t.category === REPAY ? "repay" : t.category === REIMB ? "reimb" : "normal");
  const [iouPick, setIouPick] = useState(t.repay_for || null);
  const [workPick, setWorkPick] = useState(() => tx.filter((x) => x.reimbursed_by === t.id).map((x) => x.id));
  const [payOpen, setPayOpen] = useState(!!(t.reimb_amount || t.bonus_amount));
  const [extra, setExtra] = useState(t.reimb_amount || t.bonus_amount ? String(r2((Number(t.reimb_amount) || 0) + (Number(t.bonus_amount) || 0))) : "");
  const [extraKind, setExtraKind] = useState(t.extra_kind || "Bonus");
  const [rmArmed, setRmArmed] = useState(false);
  const [split, setSplit] = useState(isSplit0 || draft);
  const [lines, setLines] = useState(() => (t.lines?.items || []));
  const [fromReceipt, setFromReceipt] = useState(!!t.lines?.receipt);
  const [rate, setRateRaw] = useState(() => t.tax_rate ?? t.lines?.receiptRate ?? settings.tax_rate ?? null);
  const [receiptRate, setReceiptRate] = useState(t.lines?.receiptRate ?? null);
  const [dirty, setDirty] = useState(false);
  // Changing the rate re-figures tax on the taxed items at that rate (instead of the receipt's split).
  const setRate = (v) => { setRateRaw(v); setLines((l) => l.map((x) => (x.taxed ? { ...x, tax: null } : x))); setDirty(true); };
  const editLines = (l) => { setLines(l); setDirty(true); };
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
  // Split: items in a note-required category (like Miscellaneous) need a name; the
  // purchase note is only needed if the rest of it goes to that category.
  const needsName = (l) => Number(l.price) && cats.find((c) => c.id === l.category_id)?.note_required && !(l.name || "").trim();
  const unnamed = split ? lines.filter(needsName) : [];
  const acct = accounts.find((a) => a.id === t.account_id);
  const where = t.manual ? `${t.paid_with || "Cash"} · added by you` : acct ? `${acct.nickname || acct.name} ••${acct.mask}` : "";
  const isReturn = t.amount < 0 && cat?.grp !== "income" && sel !== TRANSFER;
  const total = Math.abs(t.amount);
  const result = useMemo(() => split ? buildSplits(total, sel, lines.filter((l) => Number(l.price)), rate, fromReceipt) : null, [split, total, sel, lines, rate, fromReceipt]);
  const noteMissing = split
    ? unnamed.length > 0 || (cat?.note_required && (result?.rest ?? 0) > 0.004 && !note.trim())
    : cat?.note_required && !note.trim();
  const canSplit = sel !== TRANSFER && cat?.grp !== "income" && !isFundBill(cat) && !work && !owe;
  const outgoing = t.amount > 0, incoming = t.amount < 0;
  const special = incoming && inKind !== "normal"; // payback or reimbursement: no category needed
  const shareBad = owe && !(Number(oweAmt) > 0 && Number(oweAmt) < total && who.trim());
  const usual = useMemo(() => (cat?.grp === "income" ? usualPaycheck(tx, sel, t.id) : null), [tx, sel, t.id, cat]);
  const reimbPicked = r2(waitingWork.filter((x) => workPick.includes(x.id)).reduce((s, x) => s + x.amount, 0));

  // Remove the receipt photo (wrong receipt?). A split made from it is cleared too.
  async function removeReceipt() {
    if (!rmArmed) return setRmArmed(true);
    setRmArmed(false);
    if (path) await sb.storage.from("receipts").remove([path]);
    await saveTx(t.id, { receipt_path: null });
    setPath(null); setPhoto(null);
    if (fromReceipt) { setSplit(false); setLines([]); setFromReceipt(false); setScanNote("Receipt removed and its items cleared. Scan the right one or pick a category."); }
    else flash("Receipt removed");
  }

  // Link (or unlink) work expenses to the deposit that paid them back.
  async function linkWork(ids) {
    for (const x of tx.filter((x) => x.reimbursed_by === t.id && !ids.includes(x.id))) await saveTx(x.id, { reimb_status: "waiting", reimbursed_by: null });
    for (const id of ids) await saveTx(id, { reimb_status: "paid", reimbursed_by: t.id });
  }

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
  // Scan the photo that's already attached (no need to take it again).
  async function scanSaved() {
    setError(""); setBusy("Reading receipt…");
    try {
      const blob = await (await fetch(photo)).blob();
      const { base64 } = await shrink(blob);
      await scan(base64);
    } catch (e) { setError("Couldn't open the saved photo. Tap Replace receipt photo and choose it again."); setBusy(""); }
  }
  async function scan(base64) {
    setBusy("Reading receipt…"); setScanNote("");
    try {
      const r = await api("/api/receipt/scan", { image: base64, total });
      if (!r.items?.length) throw new Error("Couldn't find any items on that receipt.");
      const items = allocTax(r.items, r.tax).map((i) => ({ ...i }));
      setLines(items); setSplit(true); setFromReceipt(true);
      // The tax rate on this receipt: printed on it, or worked out from the tax and the taxed items.
      const taxedSub = items.filter((i) => i.taxed).reduce((s2, i) => s2 + (Number(i.price) || 0), 0);
      const rr = r.tax_rate || (r.tax > 0 && taxedSub > 0 ? Math.round((r.tax / taxedSub) * 10000) / 100 : null);
      setRateRaw(rr ?? rate); setReceiptRate(rr);
      // Main category = the one with the most money on the receipt.
      const by = {}; items.forEach((i) => { if (i.category_id) by[i.category_id] = (by[i.category_id] || 0) + i.price + i.tax; });
      const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0]?.[0];
      if (top) setSel(top);
      // Keep the scan with the purchase right away, even if you close it before saving.
      await saveTx(t.id, { lines: { items, main: top || sel, receipt: true, receiptRate: rr }, tax_rate: rr ?? null });
      const sum = r2(items.reduce((s, i) => s + (Number(i.price) || 0) + (i.tax || 0), 0));
      setScanNote(Math.abs(sum - total) > 0.5
        ? `The receipt adds up to ${money(sum)}, but the charge was ${money(total)}. The difference goes to the main category. Check the items.`
        : `Read ${items.length} items. Check them, change any category, then save.`);
    } catch (e) { setError(e.message); }
    setBusy("");
  }

  async function save() {
    const base = { note: note.trim() || null, reviewed: true };
    // Work expense: out of the budget until reimbursed.
    if (outgoing && work) {
      await saveTx(t.id, { ...base, work: true, reimb_status: t.reimb_status === "paid" ? "paid" : "waiting", category: null, splits: null, lines: null, iou: null });
      flash("Marked as a work expense · waiting for reimbursement"); onClose(); return;
    }
    if (t.work) await saveTx(t.id, { work: false, reimb_status: null });
    // A friend paying you back.
    if (special && inKind === "repay") {
      const p = tx.find((x) => x.id === iouPick); if (!p) return setError("Pick who's paying you back.");
      const patch = repayPatches(p, t);
      await saveTx(t.id, { ...base, ...patch.deposit });
      await saveTx(p.id, patch.purchase);
      flash(`${p.iou.who} paid you back · not counted as income`); onClose(); return;
    }
    // A work reimbursement deposit.
    if (special && inKind === "reimb") {
      if (!workPick.length) return setError("Pick the work expenses this pays back.");
      await saveTx(t.id, { ...base, category: REIMB, reimb_amount: null, bonus_amount: null });
      await linkWork(workPick);
      flash(`${money(reimbPicked)} reimbursed · not counted as income`); onClose(); return;
    }
    if (t.category === REPAY && t.repay_for) { // was a payback, now isn't
      const p = tx.find((x) => x.id === t.repay_for);
      if (p?.iou) await saveTx(p.id, { iou: { ...p.iou, status: "waiting", paid_by: null } });
      await saveTx(t.id, { repay_for: null });
    }
    // Paycheck extras.
    if (incoming && cat?.grp === "income") {
      const ex = payOpen ? Number(extra) || 0 : 0;
      const reimb = payOpen ? reimbPicked : 0;
      await saveTx(t.id, { reimb_amount: reimb || null, bonus_amount: r2(ex - reimb) > 0 ? r2(ex - reimb) : null, extra_kind: r2(ex - reimb) > 0 ? extraKind : null });
      await linkWork(payOpen ? workPick : []);
    }
    // Someone's paying me back.
    const iou = outgoing && owe && !split ? { who: who.trim(), amount: r2(Number(oweAmt)), status: t.iou?.status === "paid" ? "paid" : "waiting", paid_by: t.iou?.paid_by || null, since: t.iou?.since || todayStr() } : null;
    if (outgoing) await saveTx(t.id, { iou: iou || (t.iou?.status === "forgiven" ? t.iou : null) });
    if (split) {
      if (result.error) return;
      if (result.splits.length < 2) { setSplit(false); }
      else {
        const usedRate = lines.some((l) => l.taxed) ? rate : null;
        await saveTx(t.id, { category: SPLIT, splits: result.splits, lines: { items: lines.filter((l) => Number(l.price)), main: sel, receipt: fromReceipt, receiptRate },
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
  // Closing without saving keeps an unsaved scan (and your edits to it) for later.
  async function close() {
    if (split && fromReceipt && lines.length && (dirty || !t.lines?.receipt)) {
      await saveTx(t.id, { lines: { items: lines, main: sel, receipt: true, receiptRate }, tax_rate: rate ?? null });
    }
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
      <div className="scrim" onClick={close} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Purchase">
        <div className="sheettop"><div className="grab" /><button type="button" className="iconbtn" aria-label="Help: learn how this works" onClick={onHelp}>?</button></div>
        <div>
          <div className="amtbig">{t.amount < 0 ? "+" : ""}{money(Math.abs(t.amount))}</div>
          <div className="muted">{isReturn ? "Return · " : ""}{t.merchant || t.description}</div>
          <div className="sm muted">{dayLabel(t.date)} · {where}{t.pending ? " · Pending" : ""}</div>
        </div>

        {!(outgoing && work) && !special && !split && (<>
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
        </>)}

        {outgoing && !split && <OweBox on={owe} setOn={(v) => { setOwe(v); if (v) setWork(false); }} who={who} setWho={setWho} amt={oweAmt} setAmt={setOweAmt} total={total} />}
        {outgoing && !split && <WorkBox on={work} setOn={(v) => { setWork(v); if (v) setOwe(false); }} />}
        {incoming && <IncomingKind kind={inKind} setKind={setInKind} ious={ious} work={waitingWork} />}
        {special && inKind === "repay" && <PickIou ious={ious} pick={iouPick} setPick={setIouPick} />}
        {special && inKind === "reimb" && <PickWork work={waitingWork} picked={workPick} setPicked={setWorkPick} />}
        {incoming && !special && cat?.grp === "income" && (
          <PayExtras amount={total} usual={usual} open={payOpen} setOpen={setPayOpen} extra={extra} setExtra={setExtra}
            work={waitingWork} picked={workPick} setPicked={setWorkPick} kind={extraKind} setKind={setExtraKind} />
        )}

        {canSplit && t.amount > 0 && (
          <div className="btns">
            {!split && <button type="button" className="mini" id="splitBtn" onClick={() => { setSplit(true); if (!lines.length) setLines([{ name: "", price: "", category_id: null, taxed: false }]); }}>Split across categories</button>}
            {split && <button type="button" className="mini" onClick={() => { setSplit(false); setFromReceipt(false); }}>Don&apos;t split</button>}
            {scanReady && <button type="button" className="mini" id="scanBtn" disabled={!!busy} onClick={() => { if (photo) return scanSaved(); scanAfterPick.current = true; fileRef.current?.click(); }}>{photo ? "Scan this receipt" : "Scan receipt"}</button>}
          </div>
        )}
        {busy && <div className="reading"><i />{busy}</div>}
        {scanNote && <div className="sm muted">{scanNote}</div>}
        {split && <SplitEditor lines={lines} setLines={editLines} receiptRate={receiptRate} restCat={sel} setRestCat={setSel} cats={cats} rate={rate} setRate={setRate} makeStd={makeStd} setMakeStd={setMakeStd}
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
              <button type="button" className="chip" aria-pressed={role === "refund"} onClick={() => setRole("refund")}>A refund or credit</button>
            </div>
            <span className="sm muted">{role === "set_aside"
              ? "Goes into the savings fund and counts as this month's set-aside."
              : role === "refund" ? "Money back from the company. It doesn't change the fund or your budget."
              : "Paid from the savings fund, so it won't count against this month (except any part the fund can't cover)."}</span>
          </div>
        )}

        <label className="fieldlbl" htmlFor="note">What was this for?</label>
        <textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Groceries for the week, birthday gift for Mom" />
        {noteMissing && <div className="sm warn">{split
          ? unnamed.length ? `Give each ${cats.find((c) => c.id === unnamed[0].category_id)?.name} item a name so you know later what it was.` : `The rest of this purchase goes to ${cat.name}, so add a note below about what it was.`
          : `${cat.name} purchases need a note so you know later what they were.`}</div>}

        <div className="receipt">
          {photo ? <a href={photo} target="_blank" rel="noreferrer"><img src={photo} alt="Receipt" /></a> : null}
          <div className="btns">
            <button type="button" className="mini" disabled={!!busy} onClick={() => { scanAfterPick.current = false; fileRef.current?.click(); }}>{path ? "Replace receipt photo" : "Add receipt photo"}</button>
            {path && <button type="button" className="linkbtn" disabled={!!busy} onClick={removeReceipt}>{rmArmed ? `Tap again to remove${fromReceipt ? " (clears the scanned items)" : ""}` : "Remove receipt"}</button>}
          </div>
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
          <button className="btn" type="button" onClick={close}>Later</button>
          <button className="btn primary" type="button" onClick={save} disabled={!!busy || shareBad || (special ? (inKind === "repay" ? !iouPick : !workPick.length) : outgoing && work ? false : noteMissing || (split ? !!result?.error : !sel))}>{t.reviewed ? "Save" : "Save & approve"}</button>
        </div>
      </section>
    </>
  );
}
