"use client";
// Extra sections of the purchase screen: someone paying you back, work expenses,
// money coming in (paybacks, reimbursements) and paycheck extras.
import { money, shortDate } from "@/lib/format";
import { r2 } from "@/lib/budget";

export function OweBox({ on, setOn, who, setWho, amt, setAmt, total }) {
  const share = Number(amt);
  return (
    <div className="optbox" id="oweBox">
      <label className="checkrow"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span><b>Someone&apos;s paying me back</b><small className="muted"> Only your share counts in your budget</small></span></label>
      {on && (
        <div className="optin">
          <div className="slrow">
            <input type="text" maxLength={30} placeholder="Who (e.g. Sam)" value={who} onChange={(e) => setWho(e.target.value)} aria-label="Who is paying you back" />
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" min="0" placeholder="Their share" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Their share" /></div>
          </div>
          <div className="btns">{[2, 3, 4].map((n) => (
            <button key={n} type="button" className="mini" onClick={() => setAmt(((total * (n - 1)) / n).toFixed(2))}>{n === 2 ? "Split 2 ways" : `${n} ways`}</button>
          ))}</div>
          <span className="sm muted">{share > 0 && share < total ? `Your share: ${money(r2(total - share))} counts in your budget. ${money(share)} waits to be paid back.`
            : share >= total ? "Their share has to be less than the total." : ""}</span>
        </div>
      )}
    </div>
  );
}

export function WorkBox({ on, setOn }) {
  return (
    <div className="optbox" id="workBox">
      <label className="checkrow"><input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} />
        <span><b>Work expense</b><small className="muted"> I&apos;ll be reimbursed, so it won&apos;t count against my budget</small></span></label>
    </div>
  );
}

// Money coming in: income/refund, a friend paying you back, or a work reimbursement.
export function IncomingKind({ kind, setKind, ious, work }) {
  const opts = [["normal", "Income or a refund"], ...(ious.length ? [["repay", "Someone paying me back"]] : []), ...(work.length ? [["reimb", "Work reimbursement"]] : [])];
  if (opts.length < 2) return null;
  return (
    <div className="field"><div className="fieldlbl">This money is…</div>
      <div className="chips">{opts.map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
    </div>
  );
}

export function PickIou({ ious, pick, setPick }) {
  return (
    <div className="field"><div className="fieldlbl">Who&apos;s paying you back?</div>
      <div className="list">{ious.map((t) => (
        <label className="checkrow pickrow" key={t.id}><input type="radio" name="iou" checked={pick === t.id} onChange={() => setPick(t.id)} />
          <span style={{ flex: 1 }}>{t.iou.who} · {t.merchant} <small className="muted">{shortDate(t.date)}</small></span><b className="num">{money(t.iou.amount)}</b></label>
      ))}</div>
      <span className="sm muted">It won&apos;t count as income.</span>
    </div>
  );
}

export function PickWork({ work, picked, setPicked, label = "Which work expenses does this pay back?" }) {
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  return (
    <div className="field"><div className="fieldlbl">{label}</div>
      <div className="list">{work.map((t) => (
        <label className="checkrow pickrow" key={t.id}><input type="checkbox" checked={picked.includes(t.id)} onChange={() => toggle(t.id)} />
          <span style={{ flex: 1 }}>{t.merchant || t.description} <small className="muted">{shortDate(t.date)}</small></span><b className="num">{money(t.amount)}</b></label>
      ))}</div>
    </div>
  );
}

const KINDS = ["Bonus", "Raise", "Overtime or commission", "Other"];

// A paycheck bigger than usual: say what the extra was.
export function PayExtras({ amount, usual, open, setOpen, extra, setExtra, work, picked, setPicked, kind, setKind }) {
  const reimb = r2(work.filter((t) => picked.includes(t.id)).reduce((s, t) => s + t.amount, 0));
  const rest = r2((Number(extra) || 0) - reimb);
  const bigger = usual && amount > usual * 1.1;
  if (!open) return (
    <div className="optbox">
      {bigger && <span className="sm">This paycheck is {money(r2(amount - usual))} more than your usual {money(usual)}.</span>}
      <button type="button" className="mini" style={{ justifySelf: "start" }} onClick={() => { setOpen(true); if (bigger && !extra) setExtra(String(r2(amount - usual))); }}>
        This paycheck included a bonus or reimbursement</button>
    </div>
  );
  return (
    <div className="optbox">
      {usual ? <div className="sumrows"><div><span>Usual paycheck</span><b>{money(usual)}</b></div><div><span>This paycheck</span><b>{money(amount)}</b></div></div> : null}
      <div className="field"><label htmlFor="extraAmt">Extra in this paycheck</label>
        <div className="moneyin"><span>$</span><input id="extraAmt" type="number" inputMode="decimal" step="0.01" min="0" value={extra} onChange={(e) => setExtra(e.target.value)} /></div></div>
      {work.length > 0 && <PickWork work={work} picked={picked} setPicked={setPicked} label="Work reimbursements included" />}
      {rest > 0.004 && (
        <div className="field"><label htmlFor="extraKind">The other {money(rest)} is</label>
          <select id="extraKind" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></div>
      )}
      <div className="sumrows">
        <div><span>Counts as pay</span><b>{money(r2(amount - reimb))}</b></div>
        <div><span>Reimbursement, not pay</span><b>{money(reimb)}</b></div>
      </div>
      {rest < -0.004 && <span className="err">The reimbursements add up to more than the extra.</span>}
    </div>
  );
}
