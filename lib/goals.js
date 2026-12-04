// Goals, leftovers and planned money moves. Pure functions.
import { r2, looksLikeTransfer, TRANSFER, shiftMonth } from "./budget";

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

// A loan's balance: from the linked account, or the balance you typed in minus
// extra payments made after that date (transfers you marked, and planned moves
// you checked off with "I moved it").
export function loanExtras(g, tx, moves = []) {
  const fromTx = tx.filter((t) => t.goal_id === g.id && t.amount > 0).map((t) => ({ date: t.date, amount: Math.abs(t.amount), what: t.merchant || t.description || "Transfer" }));
  const fromMoves = moves.filter((m) => m.goal_id === g.id && m.kind === "goal" && m.status === "done" && !m.tx_id)
    .map((m) => ({ date: m.decided_at.slice(0, 10), amount: Number(m.amount), what: m.detail ? "Leftovers" : "Extra payment", move: true }));
  const since = g.balance_date || "1900-01-01";
  return [...fromTx, ...fromMoves].sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ ...x, counted: !g.account_id && (x.move ? x.date >= since : x.date > since) }));
}

export function loanBalance(g, accounts, tx, moves = []) {
  const a = g.account_id && accounts.find((x) => x.id === g.account_id);
  if (a) return Number(a.current_balance) || 0;
  const extra = loanExtras(g, tx, moves).filter((x) => x.counted).reduce((s, x) => s + x.amount, 0);
  return r2(Math.max(0, (Number(g.balance) || 0) - extra));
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
