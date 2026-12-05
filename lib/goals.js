// Goals, leftovers and planned money moves. Pure functions.
import { r2, looksLikeTransfer, TRANSFER, shiftMonth, effectiveCategory } from "./budget";

// ---------- Loans ----------
// Months to pay off and total interest, paying `payment + extra` every month.
export function payoff(balance, apr, payment, extra = 0) {
  const r = (Number(apr) || 0) / 100 / 12;
  const pay = (Number(payment) || 0) + (Number(extra) || 0);
  let b = Number(balance) || 0, months = 0, interest = 0;
  if (b <= 0) return { months: 0, interest: 0 };
  if (pay <= b * r) return { months: Infinity, interest: Infinity }; // payment doesn't cover interest
  while (b > 0.005 && months < 1200) {
    const i = b * r;
    interest += i;
    b = b + i - pay;
    months++;
  }
  return { months, interest: r2(interest) };
}

export function payoffDate(months, from = new Date()) {
  if (!isFinite(months)) return null;
  const d = new Date(from.getFullYear(), from.getMonth() + months, 1);
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

// ---------- Loan payments ----------
// Every payment on a loan: ones you typed in, charges in its payment category
// (like "Car payment"), transfers you marked as extra payments, and leftovers you
// sent to it. For a loan that isn't linked, payments after the "balance as of"
// date lower the balance: regular payments by their principal (payment minus the
// interest built up since the last payment), extra payments by the full amount.
export function loanPayments(g, tx, moves = [], cats = []) {
  const out = [];
  // Entries with kind "fix" aren't payments: they hold your changes to one
  // payment: its type (as: regular | extra), the principal from your loan
  // statement, and the date it posted.
  const fixes = {};
  for (const p of g.payments || []) if (p.kind === "fix") fixes[p.ref] = p;
  for (const p of g.payments || []) if (p.kind !== "fix") out.push({ id: p.id, date: p.date, amount: Number(p.amount), kind: p.kind || "regular", source: "manual" });
  if (g.pay_category_id) for (const t of tx) {
    if (t.amount > 0 && effectiveCategory(t, cats) === g.pay_category_id) out.push({ id: t.id, date: t.date, amount: t.amount, kind: "regular", source: "bill", what: t.merchant });
  }
  for (const t of tx) if (t.goal_id === g.id && t.amount > 0) out.push({ id: t.id, date: t.date, amount: t.amount, kind: "extra", source: "transfer", what: t.merchant || t.description });
  for (const m of moves) if (m.goal_id === g.id && m.kind === "goal" && m.status === "done" && !m.tx_id)
    out.push({ id: m.id, date: m.decided_at.slice(0, 10), amount: Number(m.amount), kind: "extra", source: m.detail ? "leftovers" : "manual-move" });
  const since = g.balance_date || "1900-01-01";
  // Car loans charge simple interest by the day: balance × rate ÷ 365 × days
  // since the last payment (or since the loan started).
  const daily = (Number(g.apr) || 0) / 100 / 365;
  const days = (a, b) => Math.max(0, Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5));
  // Work out principal oldest → newest
  let bal = Number(g.balance) || 0, last = since;
  for (const p of out) {
    const f = fixes[p.id];
    if (!f) continue;
    if (f.date && f.date !== p.date) { p.bankDate = p.date; p.date = f.date; }
    if (f.as && f.as !== p.kind) { p.origKind = p.kind; p.kind = f.as; } // you changed its type
  }
  const asc = out.sort((x, y) => x.date.localeCompare(y.date) || (x.kind === "regular" ? -1 : 1));
  for (const p of asc) {
    const d = p.bankDate || p.date;
    p.counted = !g.account_id && (p.source === "bill" || p.source === "transfer" ? d > since : d >= since);
    if (!p.counted) continue;
    const f = fixes[p.id];
    if (p.kind === "regular" && f && f.principal != null) {
      p.principal = r2(Math.min(bal, Number(f.principal)));
      p.fixed = true;
    } else if (p.kind === "regular") {
      // Anything over your usual payment is extra and goes all to principal.
      const std = Number(g.payment) > 0 ? Math.min(p.amount, Number(g.payment)) : p.amount;
      p.extraPart = r2(p.amount - std);
      const interest = Math.min(std, r2(bal * daily * days(last, p.date)));
      p.principal = r2(Math.min(bal, p.amount - interest));
    } else {
      p.principal = r2(Math.min(bal, p.amount));
    }
    p.interest = r2(p.amount - p.principal);
    bal = r2(bal - p.principal);
    last = p.date;
  }
  return { list: asc.slice().reverse(), balance: r2(Math.max(0, bal)) };
}

// What's in your savings: linked savings accounts, plus accounts you added by
// hand with "saving" in the name. null when there's no savings account.
export function savingsBalance(accounts = [], manualAccounts = []) {
  const linked = accounts.filter((a) => a.type === "depository" && /saving|money market/i.test(a.subtype || ""));
  const manual = manualAccounts.filter((m) => m.type === "depository" && /sav/i.test(m.name || ""));
  if (!linked.length && !manual.length) return null;
  return r2(linked.reduce((s, a) => s + (Number(a.current_balance) || 0), 0) + manual.reduce((s, m) => s + (Number(m.balance) || 0), 0));
}

export function loanBalance(g, accounts, tx, moves = [], cats = []) {
  const a = g.account_id && accounts.find((x) => x.id === g.account_id);
  if (a) return Number(a.current_balance) || 0;
  return loanPayments(g, tx, moves, cats).balance;
}

// ---------- Savings goals ----------
// Saved = already saved + money moves that went through + transfers you marked for the goal.
export function goalSaved(g, moves, tx) {
  const fromMoves = moves.filter((m) => m.goal_id === g.id && m.kind === "goal" && m.status === "done");
  const used = new Set(fromMoves.map((m) => m.tx_id).filter(Boolean));
  const direct = tx.filter((t) => t.goal_id === g.id && !used.has(t.id));
  const amt = fromMoves.reduce((s, m) => s + Number(m.amount), 0) + direct.reduce((s, t) => s + Math.abs(t.amount), 0);
  return r2(Number(g.saved_start || 0) + amt);
}

// ---------- Rollovers ----------
// Money rolled over from last month adds to that category's budget this month only.
export function rolloversFor(moves, monthKey) {
  const prev = shiftMonth(monthKey, -1);
  const out = {};
  for (const m of moves) if (m.kind === "rollover" && m.month === prev && m.category_id) out[m.category_id] = r2((out[m.category_id] || 0) + Number(m.amount));
  return out;
}

// ---------- Matching planned moves to bank transfers ----------
// A waiting move matches a transfer of about the same amount (within $1) made
// on or after the day you planned it. Returns [{move, tx}] pairs to save.
export function matchMoves(moves, tx, cats) {
  const taken = new Set(moves.map((m) => m.tx_id).filter(Boolean));
  const pairs = [];
  const waiting = moves.filter((m) => m.kind === "goal" && m.status === "waiting").sort((a, b) => a.decided_at.localeCompare(b.decided_at));
  for (const m of waiting) {
    const from = new Date(new Date(m.decided_at).getTime() - 864e5).toISOString().slice(0, 10);
    const hit = tx.find((t) => !taken.has(t.id) && t.amount > 0 && t.date >= from &&
      (t.category === TRANSFER || (!t.category && looksLikeTransfer(t)) || t.goal_id === m.goal_id) &&
      Math.abs(t.amount - Number(m.amount)) <= 1);
    if (hit) { taken.add(hit.id); pairs.push({ move: m, tx: hit }); }
  }
  return pairs;
}

export const daysWaiting = (m) => Math.floor((Date.now() - new Date(m.decided_at).getTime()) / 864e5);
