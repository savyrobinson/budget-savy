"use client";
import { GROUPS } from "@/lib/budget";
import { lineAmount } from "@/lib/split";
import { money } from "@/lib/format";

// The items in a split purchase. Manual splits list only the exceptions; the
// main category gets the rest. Scanned receipts list every item.
export default function SplitEditor({ lines, setLines, cats, rate, setRate, makeStd, setMakeStd, stdRate, result, fromReceipt, receiptRate, restCat, setRestCat }) {
  const set = (i, patch) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const needsRate = lines.some((l) => l.taxed); // any taxed item: show the rate for this purchase
  const spendCats = cats.filter((c) => c.grp !== "income");

  return (
    <div className="split">
      <div className="field">
        <label htmlFor="allCat">Put everything in</label>
        <select id="allCat" value="" onChange={(e) => { const v = e.target.value; if (!v) return; setLines(lines.map((l) => ({ ...l, category_id: v }))); setRestCat(v); }}>
          <option value="">Choose a category for all items…</option>
          {GROUPS.filter((g) => g.id !== "income").map((g) => (
            <optgroup key={g.id} label={g.label}>
              {spendCats.filter((c) => c.grp === g.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </optgroup>
          ))}
        </select>
        <span className="sm muted">Sets every item at once. Then change just the ones that belong somewhere else.</span>
      </div>
      <div className="fieldlbl">{fromReceipt ? "Items on the receipt" : "Items"}</div>
      {lines.map((l, i) => (
        <div className="sline" key={i}>
          <div className="slrow">
            <input type="text" maxLength={60} placeholder={cats.find((c) => c.id === l.category_id)?.note_required ? "What is it? (required)" : "Item (optional)"} className={cats.find((c) => c.id === l.category_id)?.note_required && !(l.name || "").trim() && Number(l.price) ? "needname" : ""} value={l.name || ""} onChange={(e) => set(i, { name: e.target.value })} aria-label="Item" />
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={l.price ?? ""}
              onChange={(e) => set(i, { price: e.target.value === "" ? "" : Number(e.target.value), qty: 1, unit_price: null, ...(l.tax != null ? { tax: null } : {}) })} aria-label="Price" /></div>
          </div>
          <div className="slrow">
            <select value={l.category_id || ""} onChange={(e) => set(i, { category_id: e.target.value || null })} aria-label="Category">
              <option value="">Category…</option>
              {GROUPS.filter((g) => g.id !== "income").map((g) => (
                <optgroup key={g.id} label={g.label}>
                  {spendCats.filter((c) => c.grp === g.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </optgroup>
              ))}
            </select>
            <label className="checkrow taxchk"><input type="checkbox" checked={!!l.taxed} onChange={(e) => set(i, { taxed: e.target.checked, tax: null })} /> Taxed</label>
          </div>
          <div className="sm muted slfoot">
            <span>
              {l.qty > 1 ? `${l.qty} × ${money(l.unit_price ?? Number(l.price) / l.qty)}` : ""}
              {l.qty > 1 && l.taxed && Number(l.price) ? " · " : ""}
              {l.taxed && Number(l.price) ? `${money(lineAmount(l, rate))} with tax` : ""}
            </span>
            <button type="button" className="linkbtn" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</button>
          </div>
        </div>
      ))}
      <button type="button" className="mini" style={{ justifySelf: "start" }} onClick={() => setLines([...lines, { name: "", price: "", category_id: null, taxed: false }])}>+ Add item</button>

      {result && result.rest > 0.004 && (
        <div className="sline restline">
          <div className="slrow"><b>Rest of the purchase</b><b className="num">{money(result.rest)}</b></div>
          <select value={restCat || ""} onChange={(e) => setRestCat(e.target.value || null)} aria-label="Category for the rest">
            <option value="">Category for the rest…</option>
            {GROUPS.filter((g) => g.id !== "income").map((g) => (
              <optgroup key={g.id} label={g.label}>
                {spendCats.filter((c) => c.grp === g.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
          <span className="sm muted">Whatever the items above don&apos;t cover.</span>
        </div>
      )}

      {needsRate && (
        <div className="field">
          <label htmlFor="taxRate">Sales tax rate for this purchase (%)</label>
          {receiptRate != null && <span className="sm muted">Read from the receipt: {receiptRate}%.{Number(rate) !== Number(receiptRate) ? " You changed it, so tax is figured at your rate." : ""}</span>}
          <input id="taxRate" type="number" inputMode="decimal" step="0.01" min="0" max="20" placeholder="e.g. 8.1" value={rate ?? ""} onChange={(e) => setRate(e.target.value === "" ? null : Number(e.target.value))} />
          {Number(rate) !== Number(stdRate) && rate != null && (
            <label className="checkrow"><input type="checkbox" checked={makeStd} onChange={(e) => setMakeStd(e.target.checked)} /> Make {rate}% my standard rate{stdRate != null ? ` (now ${stdRate}%)` : ""}</label>
          )}
          <span className="sm muted">Groceries usually aren&apos;t taxed in Washington, so leave those unchecked.</span>
        </div>
      )}

      {result && (result.error
        ? <div className="err">{result.error}</div>
        : <div className="sumrows">
            {result.splits.map((sp) => <div key={sp.category_id}><span>{cats.find((c) => c.id === sp.category_id)?.name}</span><b>{money(sp.amount)}</b></div>)}
            {result.adjusted ? <span className="sm muted">Took {money(-result.adjusted)} off the biggest category so it matches the charge.</span> : null}
          </div>)}
    </div>
  );
}
