"use client";
import { Fragment, useState } from "react";
import { layoutOrder } from "@/lib/layout";
import { EditLayoutButton } from "./LayoutEditor";
import { supabase } from "@/lib/supabaseBrowser";
import { payoff, payoffDate, loanPayments, goalSaved, savingsBalance } from "@/lib/goals";
import { shortDate } from "@/lib/format";
import { thisMonth, todayStr, r2, monthSummary } from "@/lib/budget";
import { isFundBill } from "@/lib/bills";
import { money } from "@/lib/format";

export default function GoalsTab({ goals, setGoals, accounts, manualAccounts = [], tx, moves, cats, session, load, flash, setError, settings = {}, setSettings }) {
  const [form, setForm] = useState(null); // null | {kind} | goal being edited
  const loans = goals.filter((g) => g.kind === "loan");
  const saves = goals.filter((g) => g.kind === "savings");
  const totalSaved = r2(saves.reduce((s, g) => s + goalSaved(g, moves, tx), 0));
  // Yearly / 6-month bill funds (like car insurance), from this month's budget math
  const funds = monthSummary(tx, cats || [], thisMonth()).groups.bills.filter(isFundBill);
  const fundTotal = r2(funds.reduce((s, c) => s + c.fund.saved, 0));
  const inSavings = savingsBalance(accounts, manualAccounts);
  const assigned = r2(totalSaved + fundTotal);
  const unassigned = inSavings == null ? null : r2(inSavings - assigned);

  return (
    <>
      <h1>Goals</h1>

      {(() => {
        const blocks = {
          savings: <>
      {(inSavings != null || saves.length > 0 || funds.length > 0) && (
        <section className="card" id="sec-savetotal">
          <div className="top"><h2>Your savings</h2><b className="num big">{money(inSavings ?? assigned)}</b></div>
          <div className="sumrows">
            {saves.map((g) => <div key={g.id}><span>{g.name}</span><b>{money(goalSaved(g, moves, tx))}</b></div>)}
            {funds.map((c) => <div key={c.id}><span>{c.name} fund</span><b>{money(c.fund.saved)}</b></div>)}
            {unassigned != null && unassigned >= 0.005 && <div><span>Not assigned yet</span><b>{money(unassigned)}</b></div>}
          </div>
          {unassigned != null && unassigned < -0.004 && <span className="sm err">Your goals and bill funds add up to {money(-unassigned)} more than is in savings.</span>}
          {inSavings == null && <span className="sm muted">Link your savings account (or add it by hand with &quot;savings&quot; in the name) to see your full total and what&apos;s not assigned yet.</span>}
        </section>
      )}
      </>,
          goals: <>
      <section className="card" id="sec-savings">
        <div className="top"><h2>Savings goals</h2>{saves.length > 0 && <span className="sm muted">{money(totalSaved)} saved</span>}</div>
        {!saves.length && <span className="sm muted">Split your savings into goals, like an emergency fund or a trip, and track each one.</span>}
        {saves.map((g) => <SavingsGoal key={g.id} g={g} saved={goalSaved(g, moves, tx)} session={session} load={load} flash={flash} setError={setError} onEdit={() => setForm(g)} />)}
        <button type="button" className="mini" style={{ justifySelf: "start" }} onClick={() => setForm({ kind: "savings" })}>+ Add a savings goal</button>
      </section>
      </>,
          funds: <>
      {funds.length > 0 && (
        <section className="card" id="sec-billfunds">
          <h2>Bill funds</h2>
          {funds.map((c) => {
            const f = c.fund, pct = f.amount ? Math.min(1, f.saved / f.amount) : 0;
            return (
              <div className="fund" key={c.id}>
                <div className="top"><b>{c.name}</b><span className="num">{money(f.saved)} <small className="muted">of {money(f.amount, 0)}</small></span></div>
                <span className="bar sm" aria-hidden="true" style={{ display: "block" }}><i style={{ width: `${pct * 100}%` }} /></span>
                <span className="sm muted">{f.ready ? `Ready for the bill${f.due ? ` due ${new Date(f.due + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}` : ""}.`
                  : `${money(c.budget)} this month · ${f.monthsLeft} month${f.monthsLeft === 1 ? "" : "s"} until it's due${f.due ? ` (${new Date(f.due + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })})` : ""}.`}</span>
              </div>
            );
          })}
          <span className="sm muted">Set up in Settings → your bill → How often. Set-asides count when you mark a transfer as money set aside for the bill.</span>
        </section>
      )}
      </>,
          loans: <>
      {loans.map((g, i) => <LoanGoal key={g.id} first={i === 0} g={g} accounts={accounts} tx={tx} moves={moves} cats={cats} setGoals={setGoals} setError={setError} onEdit={() => setForm(g)} />)}
      <button type="button" className="mini" style={{ justifySelf: "start" }} onClick={() => setForm({ kind: "loan" })}>+ Add a loan to pay off</button>
      </>,
        };
        return layoutOrder(settings, "goals").map((k) => <Fragment key={k}>{blocks[k]}</Fragment>);
      })()}
      <EditLayoutButton page="goals" settings={settings} setSettings={setSettings} session={session} setError={setError} />

      {form && <GoalForm g={form} accounts={accounts} cats={cats} session={session} onClose={() => setForm(null)} load={load} flash={flash} setError={setError} />}
    </>
  );
}

function SavingsGoal({ g, saved, session, load, flash, setError, onEdit }) {
  const [adding, setAdding] = useState(false);
  const [amt, setAmt] = useState("");
  const pct = g.target ? Math.min(1, saved / g.target) : 0;
  async function add() {
    const a = Math.round(parseFloat(amt) * 100) / 100;
    if (!(a > 0)) return;
    const { error } = await supabase.from("money_moves").insert({ user_id: session.user.id, month: thisMonth(), amount: a, kind: "goal", goal_id: g.id, status: "done" });
    if (error) return setError(error.message);
    setAdding(false); setAmt(""); await load(); flash(`Added ${money(a)} to ${g.name}`);
  }
  return (
    <div className="fund">
      <div className="top"><b>{g.name}</b><span className="num">{money(saved)}{g.target ? <small className="muted"> of {money(g.target, 0)}</small> : null}</span></div>
      {g.target > 0 && <span className="bar sm" aria-hidden="true" style={{ display: "block" }}><i style={{ width: `${pct * 100}%` }} /></span>}
      <span className="sm muted">{g.target ? (saved >= g.target ? "Goal reached!" : `${money(g.target - saved)} to go.`) : "No target set."}</span>
      {adding ? (
        <div className="btns">
          <div className="moneyin" style={{ flex: 1 }}><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus aria-label="Amount added" /></div>
          <button className="mini go" type="button" onClick={add}>Add</button><button className="mini" type="button" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      ) : (
        <div className="btns">
          <button className="linkbtn" type="button" onClick={() => setAdding(true)}>I added money</button>
          <button className="linkbtn" type="button" onClick={onEdit}>Edit</button>
        </div>
      )}
    </div>
  );
}

const PRESETS = [0, 25, 50, 100, 200];

function LoanGoal({ g, accounts, tx, moves, cats, setGoals, setError, onEdit, first }) {
  const [extra, setExtra] = useState(Number(g.extra) || 0);
  const [adding, setAdding] = useState(false);
  const newPay = () => ({ date: todayStr(), amount: g.payment ? String(g.payment) : "", kind: g.payment ? "standard" : "custom" });
  const [np, setNp] = useState(newPay);
  const [showAll, setShowAll] = useState(false);
  const [fixing, setFixing] = useState(null); // payment id being matched to the statement
  const [fx, setFx] = useState({ principal: "", date: "" });
  const [fxWarn, setFxWarn] = useState(false);
  const linked = g.account_id && accounts.find((a) => a.id === g.account_id);
  const pays = loanPayments(g, tx, moves, cats);
  const balance = linked ? Number(linked.current_balance) || 0 : pays.balance;
  const base = payoff(balance, g.apr, g.payment, 0);
  const plan = payoff(balance, g.apr, g.payment, extra);
  const missing = !g.apr || !g.payment;

  async function saveExtra(v) {
    const x = Math.max(0, Math.round(v * 100) / 100);
    setExtra(x);
    setGoals((l) => l.map((y) => (y.id === g.id ? { ...y, extra: x } : y)));
    const { error } = await supabase.from("goals").update({ extra: x }).eq("id", g.id);
    if (error) setError(error.message);
  }
  async function savePayments(list) {
    setGoals((l) => l.map((y) => (y.id === g.id ? { ...y, payments: list } : y)));
    const { error } = await supabase.from("goals").update({ payments: list }).eq("id", g.id);
    if (error) setError(error.message.includes("payments") ? `${error.message}. Did you run supabase/updates/010-loan-payments.sql?` : error.message);
  }
  async function addPayment() {
    const amount = np.kind === "standard" ? Number(g.payment) : Math.round(parseFloat(np.amount) * 100) / 100;
    if (!(amount > 0) || !np.date) return setError("Enter the payment date and amount.");
    // Standard and custom both count as your regular payment; anything over the
    // standard amount is extra principal. Principal-only is all principal.
    await savePayments([...(g.payments || []), { id: Math.random().toString(36).slice(2, 10), date: np.date, amount, kind: np.kind === "extra" ? "extra" : "regular" }]);
    setAdding(false); setNp(newPay());
  }
  async function saveFix(p) {
    const asKind = fx.as;
    let principal = null;
    if (asKind === "regular" && String(fx.principal).trim() !== "") {
      principal = Math.round(parseFloat(fx.principal) * 100) / 100;
      if (!(principal >= 0) || principal > p.amount) return setError("Enter the principal from your statement (no more than the payment).");
      if (Math.abs(principal - p.amount) < 0.005 && !(p.extraPart > 0) && !fxWarn) { setFxWarn(true); return; }
    }
    const rest = (g.payments || []).filter((x) => !(x.kind === "fix" && x.ref === p.id));
    const orig = p.origKind || p.kind, date = fx.date || p.bankDate || p.date;
    const changed = asKind !== orig || principal != null || date !== (p.bankDate || p.date);
    await savePayments(changed ? [...rest, { id: Math.random().toString(36).slice(2, 10), kind: "fix", ref: p.id, as: asKind, principal, date }] : rest);
    setFixing(null); setFxWarn(false);
  }
  const startFix = (p) => { setFixing(p.id); setFxWarn(false); setFx({ as: p.kind, principal: p.fixed ? String(p.principal) : "", date: p.date }); };
  const src = { manual: "Added by you", bill: "From checking", transfer: "Transfer", leftovers: "Leftovers", "manual-move": "Extra payment" };

  return (
    <section className="card" id={first ? "sec-loan" : undefined}>
      <div className="top"><h2>Pay off {g.name}</h2><button className="linkbtn" type="button" onClick={onEdit}>Edit</button></div>
      <div className="sumrows">
        <div><span>Balance{linked ? "" : " now"}</span><b>{money(balance)}</b></div>
        {!linked && g.balance != null && <div><span>Started at</span><b>{money(Number(g.balance))} <small className="muted">on {shortDate(g.balance_date || todayStr())}</small></b></div>}
        {g.apr ? <div><span>Interest rate</span><b>{Number(g.apr)}%</b></div> : null}
        {g.payment ? <div><span>Monthly payment</span><b>{money(g.payment)}</b></div> : null}
      </div>

      <div className="field" id="loanPays">
        <div className="top"><label>Payments</label>{!linked && !adding && <button type="button" className="mini" onClick={() => setAdding(true)}>+ Add a payment</button>}</div>
        {adding && (
          <div className="optbox">
            <div className="chips">
              {g.payment ? <button type="button" className="chip" aria-pressed={np.kind === "standard"} onClick={() => setNp({ ...np, kind: "standard" })}>Standard {money(g.payment)}</button> : null}
              <button type="button" className="chip" aria-pressed={np.kind === "custom"} onClick={() => setNp({ ...np, kind: "custom", amount: np.kind === "standard" ? "" : np.amount })}>Custom amount</button>
              <button type="button" className="chip" aria-pressed={np.kind === "extra"} onClick={() => setNp({ ...np, kind: "extra", amount: np.kind === "standard" ? "" : np.amount })}>Principal only</button>
            </div>
            <div className="slrow">
              <input type="date" max={todayStr()} value={np.date} onChange={(e) => setNp({ ...np, date: e.target.value })} aria-label="Payment date" />
              {np.kind === "standard"
                ? <b className="num">{money(g.payment)}</b>
                : <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" min="0" placeholder={np.kind === "custom" ? "Total you paid" : "Amount"} value={np.amount} onChange={(e) => setNp({ ...np, amount: e.target.value })} aria-label="Payment amount" /></div>}
            </div>
            <span className="sm muted">{np.kind === "standard" ? "Your regular payment: part interest, the rest principal."
              : np.kind === "custom" ? (g.payment ? `Your ${money(g.payment)} payment plus extra. Anything over ${money(g.payment)} goes all to principal${Number(np.amount) > Number(g.payment) ? ` (${money(Number(np.amount) - Number(g.payment))} here)` : ""}.` : "Your regular payment: part interest, the rest principal.")
              : "An additional payment on top of your regular one. All of it lowers the balance; none goes to interest."}</span>
            <div className="btns"><button type="button" className="mini go" onClick={addPayment}>Add payment</button><button type="button" className="mini" onClick={() => setAdding(false)}>Cancel</button></div>
          </div>
        )}
        {!pays.list.length && <span className="sm muted">No payments yet.{linked ? "" : " Add past payments, or pick the category your payments come from (tap Edit) so they're counted automatically."}</span>}
        {(showAll ? pays.list : pays.list.slice(0, 6)).map((p) => (
          <div className="row" key={`${p.source}${p.id}`}>
            <div className="name">{shortDate(p.date)} · {p.kind === "extra" ? "Extra payment" : "Payment"}</div>
            <div className="amt">{money(p.amount)}</div>
            <div className="sub">
              {src[p.source]}
              {linked ? "" : p.counted ? (p.kind === "regular" ? ` · ${money(p.principal)} principal${p.extraPart > 0 && !p.fixed ? ` (incl. ${money(p.extraPart)} extra)` : ""}, ${money(p.interest)} interest` : " · all principal") : " · before your starting balance date"}
              {p.fixed ? " (from your statement)" : ""}
              {!linked && p.counted && fixing !== p.id && <> · <button type="button" className="linkbtn" style={{ padding: 0 }} onClick={() => startFix(p)}>Edit</button></>}
              {p.source === "manual" && <> · <button type="button" className="linkbtn" style={{ padding: 0 }} onClick={() => savePayments((g.payments || []).filter((x) => x.id !== p.id && x.ref !== p.id))}>Remove</button></>}
            </div>
            {fixing === p.id && (
              <div className="sub optbox fixbox">
                <div className="chips">
                  <button type="button" className="chip" aria-pressed={fx.as === "regular"} onClick={() => setFx({ ...fx, as: "regular" })}>Regular payment</button>
                  <button type="button" className="chip" aria-pressed={fx.as === "extra"} onClick={() => setFx({ ...fx, as: "extra" })}>Principal only</button>
                </div>
                <span className="sm muted">{fx.as === "extra" ? "All of it lowers the balance; none goes to interest."
                  : `Part interest, the rest principal.${p.extraPart > 0 ? ` The ${money(p.extraPart)} over your ${money(g.payment)} payment already counts as principal.` : ""} To match your lender exactly, enter the principal from your loan's payment history; leave it blank to use the estimate.`}</span>
                <div className="slrow">
                  {fx.as === "regular" && <div className="field"><label>Principal (optional)</label><div className="moneyin"><span>$</span><input type="number" inputMode="decimal" step="0.01" min="0" placeholder="From your statement" value={fx.principal} onChange={(e) => { setFx({ ...fx, principal: e.target.value }); setFxWarn(false); }} aria-label="Principal from statement" /></div></div>}
                  <div className="field"><label>Posted on</label><input type="date" value={fx.date} onChange={(e) => setFx({ ...fx, date: e.target.value })} aria-label="Date it posted" /></div>
                </div>
                {fxWarn && <span className="sm err">That&apos;s the whole payment. On a regular payment, part usually goes to interest, so enter just the principal from your statement. If it really was all principal, tap Save again (or pick Principal only).</span>}
                <div className="btns"><button type="button" className="mini go" onClick={() => saveFix(p)}>Save</button>
                  <button type="button" className="mini" onClick={() => setFixing(null)}>Cancel</button></div>
              </div>
            )}
          </div>
        ))}
        {pays.list.length > 6 && !showAll && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={() => setShowAll(true)}>Show all {pays.list.length}</button>}
        <span className="sm muted">{linked ? "The balance comes from your linked loan account." : "Payments after the starting date lower the balance: regular payments by their principal (estimated from your interest rate and the days since the last payment; tap Edit on a payment to use your lender's exact numbers or change its type). Anything over your monthly payment, and principal-only payments, lower it by the full amount."}</span>
      </div>
      {missing ? <span className="sm muted">Add the interest rate and monthly payment (tap Edit) to see your payoff plan.</span> : (
        <>
          <div className="field"><label>Extra each month</label>
            <div className="chips">{PRESETS.map((p) => <button key={p} type="button" className="chip" aria-pressed={extra === p} onClick={() => saveExtra(p)}>{p ? `+$${p}` : "None"}</button>)}</div>
            <input type="range" min="0" max="500" step="5" value={Math.min(extra, 500)} onChange={(e) => setExtra(Number(e.target.value))} onMouseUp={(e) => saveExtra(Number(e.target.value))} onTouchEnd={(e) => saveExtra(Number(e.target.value))} aria-label="Extra payment slider" />
            <div className="moneyin"><span>$</span><input type="number" inputMode="decimal" min="0" step="0.01" value={extra || ""} placeholder="Exact amount"
              onChange={(e) => setExtra(Number(e.target.value) || 0)} onBlur={(e) => saveExtra(Number(e.target.value) || 0)} aria-label="Exact extra amount" /></div>
          </div>
          {!isFinite(base.months) ? <span className="err">The monthly payment doesn&apos;t cover the interest. Check the numbers.</span> : (
            <div className="payoff">
              <div><span className="sm muted">Paid off</span><b>{payoffDate(plan.months)}</b></div>
              <div><span className="sm muted">Sooner by</span><b>{extra ? `${base.months - plan.months} month${base.months - plan.months === 1 ? "" : "s"}` : "—"}</b></div>
              <div><span className="sm muted">Interest saved</span><b>{extra ? money(base.interest - plan.interest, 0) : "—"}</b></div>
            </div>
          )}
          <span className="sm muted">{extra ? `Without extra: ${payoffDate(base.months)}, ${money(base.interest, 0)} interest. ` : ""}Extra payments you make (or leftovers you send here) show up when your bank shows the transfer.</span>
        </>
      )}
    </section>
  );
}

function GoalForm({ g, accounts, cats = [], session, onClose, load, flash, setError }) {
  const isLoan = g.kind === "loan";
  const [f, setF] = useState({
    name: g.name || "", target: g.target ?? "", saved_start: g.saved_start || "",
    account_id: g.account_id || "", balance: g.balance ?? "", apr: g.apr ?? "", payment: g.payment ?? "",
    balance_date: g.balance_date || todayStr(), pay_category_id: g.pay_category_id || "",
  });
  const [del, setDel] = useState(false);
  const loanAccts = accounts.filter((a) => a.type === "loan");
  const n = (v) => (v === "" || v == null ? null : Number(v));

  async function save() {
    if (!f.name.trim()) return setError("Give it a name");
    const row = isLoan
      ? { name: f.name.trim(), account_id: f.account_id || null, balance: n(f.balance), balance_date: f.account_id ? null : f.balance_date || todayStr(), apr: n(f.apr), payment: n(f.payment), pay_category_id: f.pay_category_id || null }
      : { name: f.name.trim(), target: n(f.target), saved_start: n(f.saved_start) || 0 };
    const { error } = g.id
      ? await supabase.from("goals").update(row).eq("id", g.id)
      : await supabase.from("goals").insert({ ...row, kind: g.kind, user_id: session.user.id });
    if (error) return setError(error.message);
    await load(); onClose(); flash(g.id ? "Saved" : `${f.name.trim()} added`);
  }
  async function remove() {
    if (!del) return setDel(true);
    const { error } = await supabase.from("goals").delete().eq("id", g.id);
    if (error) return setError(error.message);
    await load(); onClose(); flash("Deleted");
  }
  const field = (k, label, props = {}) => (
    <div className="field"><label htmlFor={`g_${k}`}>{label}</label>
      {props.money ? <div className="moneyin"><span>$</span><input id={`g_${k}`} type="number" inputMode="decimal" min="0" step="0.01" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={props.placeholder} /></div>
        : <input id={`g_${k}`} type={props.type || "text"} inputMode={props.type === "number" ? "decimal" : undefined} step="0.01" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder={props.placeholder} />}
      {props.hint && <span className="sm muted">{props.hint}</span>}</div>
  );

  return (
    <>
      <div className="scrim" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label="Goal">
        <div className="grab" />
        <h2 style={{ fontSize: 22 }}>{g.id ? "Edit" : "Add"} {isLoan ? "loan" : "savings goal"}</h2>
        {field("name", "Name", { placeholder: isLoan ? "e.g. Car loan" : "e.g. Emergency fund" })}
        {isLoan ? (
          <>
            {loanAccts.length > 0 && (
              <div className="field"><label htmlFor="g_acct">Linked loan account</label>
                <select id="g_acct" value={f.account_id} onChange={(e) => setF({ ...f, account_id: e.target.value })}>
                  <option value="">Not linked: I&apos;ll type the balance</option>
                  {loanAccts.map((a) => <option key={a.id} value={a.id}>{a.nickname || a.name} ••{a.mask}</option>)}
                </select></div>
            )}
            {!f.account_id && field("balance", "Balance", { money: true, hint: "From a loan statement. Payments after the date below are subtracted automatically." })}
            {!f.account_id && field("balance_date", "Balance as of", { type: "date" })}
            {!f.account_id && (
              <div className="field"><label htmlFor="g_paycat">Payments come from</label>
                <select id="g_paycat" value={f.pay_category_id} onChange={(e) => setF({ ...f, pay_category_id: e.target.value })}>
                  <option value="">Only payments I add by hand</option>
                  {cats.filter((c) => c.grp === "bills").map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <span className="sm muted">Pick your car payment bill and the payments from checking count automatically.</span></div>
            )}
            {field("apr", "Interest rate (APR %)", { type: "number", placeholder: "e.g. 7.4" })}
            {field("payment", "Monthly payment", { money: true })}
          </>
        ) : (
          <>
            {field("target", "Goal amount", { money: true, hint: "Leave blank for no target." })}
            {field("saved_start", "Already saved", { money: true })}
          </>
        )}
        {g.id && <button type="button" className="linkbtn" style={{ justifySelf: "start" }} onClick={remove}>{del ? "Tap again to delete" : "Delete"}</button>}
        <div className="actions">
          <button className="btn" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="button" onClick={save}>Save</button>
        </div>
      </section>
    </>
  );
}
