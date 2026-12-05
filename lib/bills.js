// Bills: due dates, and savings funds for bills charged every 6 months or yearly.
// Pure functions, shared by the screens and the daily reminder job.
import { effectiveCategory, looksLikeTransfer, r2 } from "./budget";

export const FREQS = [
  ["monthly", "Every month"],
  ["6mo", "Every 6 months"],
  ["yearly", "Once a year"],
];
export const PERIOD = { monthly: 1, "6mo": 6, yearly: 12 };
export const isFundBill = (c) => c && c.grp === "bills" && c.freq && c.freq !== "monthly";

const ym = (key) => { const [y, m] = key.split("-").map(Number); return y * 12 + (m - 1); };
const keyOf = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
export const pad = (n) => String(n).padStart(2, "0");

// Day a monthly bill is due in a given month (the 31st becomes the 30th in a 30-day month, etc.)
export function dueDateIn(monthKey, day) {
  if (!day) return null;
  const [y, m] = monthKey.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${monthKey}-${pad(Math.min(day, last))}`;
}

export function addMonths(dateStr, n) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const k = keyOf(ym(`${y}-${pad(m)}`) + n);
  return dueDateIn(k, d);
}

// For yearly bills a transaction is money set aside for the bill, the bill itself,
// or a refund/credit from the insurer (which leaves the fund alone).
// Money coming in counts as a set-aside only if it's a transfer or lands in savings.
export const fundRole = (t) => t.fund_role || (looksLikeTransfer(t) || (t.amount < 0 && t.in_savings) ? "set_aside" : t.amount < 0 ? "refund" : "bill_paid");

// Everything about a yearly/6-month bill's fund for one month.
//   target: what to set aside this month = (bill − saved before this month) ÷ months left
//   setAside: what you've set aside this month
//   shortfall: part of a bill paid this month that the fund didn't cover (counts against the month)
// Marks transactions in a savings account, so the bill fund knows which way
// a transfer went.
export function markSavings(tx, accounts) {
  const ids = new Set((accounts || []).filter((a) => a.type === "depository" && /saving|money market/i.test(a.subtype || "")).map((a) => a.id));
  return tx.map((t) => (ids.has(t.account_id) ? { ...t, in_savings: true } : t));
}

export function fundState(c, tx, cats, monthKey) {
  const amount = Number(c.bill_amount || 0);
  const start = `${monthKey}-01`;
  const events = tx
    .filter((t) => effectiveCategory(t, cats) === c.id)
    .map((t) => ({ t, role: fundRole(t), amt: Math.abs(t.amount) }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date));
  // A transfer shows up twice: leaving checking and arriving in savings. Either
  // side counts as money put in the fund; if both are marked, count it once.
  const counted = [];
  const dupOf = (e) => counted.find((x) => !x.used && x.t.in_savings !== e.t.in_savings && Math.abs(x.amt - e.amt) < 0.005 &&
    Math.abs(new Date(x.t.date + "T12:00") - new Date(e.t.date + "T12:00")) <= 4 * 864e5 && x.dir === e.dir);

  let balance = Number(c.fund_start || 0), before = null, setAside = 0, shortfall = 0, paidThisMonth = 0;
  const nextStart = `${keyOf(ym(monthKey) + 1)}-01`;
  for (const e of events) {
    if (e.t.date >= nextStart) break; // only count up to the end of this month
    if (e.role === "refund") continue; // refunds and credits don't change the fund
    if (before === null && e.t.date >= start) before = balance;
    const inMonth = e.t.date.startsWith(monthKey);
    if (e.role === "set_aside") {
      // Into the fund: out of checking, or into savings. The other way lowers it.
      const into = e.t.in_savings ? e.t.amount < 0 : e.t.amount > 0;
      e.dir = into ? 1 : -1;
      const twin = dupOf(e);
      if (twin) { twin.used = true; continue; }
      counted.push(e);
      balance += e.dir * e.amt;
      if (inMonth) setAside += e.dir * e.amt;
    } else {
      const covered = Math.min(Math.max(balance, 0), e.amt);
      balance -= covered;
      if (inMonth) { shortfall += e.amt - covered; paidThisMonth += e.amt; }
    }
  }
  if (before === null) before = balance;
  // Balance at the end of the month we're looking at (events after it aren't counted)
  const saved = r2(balance);

  const due = c.due_date || null;
  let monthsLeft = 1;
  if (due) monthsLeft = Math.max(1, ym(due.slice(0, 7)) - ym(monthKey));
  const need = Math.max(0, amount - before);
  const target = amount ? r2(need / monthsLeft) : 0;
  return {
    amount, due, saved, before: r2(before), target, setAside: r2(setAside),
    shortfall: r2(shortfall), paidThisMonth: r2(paidThisMonth), monthsLeft,
    ready: amount > 0 && saved >= amount * 0.995,
  };
}

// The bills calendar for a month: each bill's due day and whether it's paid.
export function billsCalendar(lines, monthKey) {
  const items = [];
  for (const c of lines) {
    if (isFundBill(c)) {
      if (c.due_day) items.push({ c, date: dueDateIn(monthKey, c.due_day), kind: "set_aside", amount: c.fund.target, done: c.fund.setAside >= c.fund.target * 0.95 });
      if (c.due_date && c.due_date.startsWith(monthKey)) items.push({ c, date: c.due_date, kind: "bill", amount: c.fund.amount, done: c.fund.paidThisMonth > 0 });
    } else if (c.partLines?.length) {
      for (const p of c.partLines) if (p.date) items.push({ c, part: p, date: p.date, kind: "bill", amount: p.amount, done: p.paid });
    } else if (c.due_day) {
      items.push({ c, date: dueDateIn(monthKey, c.due_day), kind: "bill", amount: c.budget, done: c.paid });
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Bill parts (e.g. Utilities = Electric + Water + Garbage) ----------
export const hasParts = (c) => Array.isArray(c?.parts) && c.parts.length > 0 && !isFundBill(c);

// Which part a charge belongs to: your choice, or a match on the company name.
export function partOf(t, c) {
  if (!hasParts(c)) return null;
  if (t.bill_part && c.parts.some((p) => p.id === t.bill_part)) return t.bill_part;
  const name = `${t.merchant || ""} ${t.description || ""}`.toLowerCase();
  const hit = c.parts.find((p) => p.match && name.includes(p.match.toLowerCase()));
  return hit ? hit.id : null;
}

// Each part's spending and status for the month.
export function partLines(c, list, monthKey) {
  return c.parts.map((p) => {
    const spent = r2(list.filter((t) => partOf(t, c) === p.id).reduce((s, t) => s + t.amount, 0));
    const amount = Number(p.amount) || 0;
    return { ...p, amount, spent, paid: amount > 0 ? spent >= amount * 0.95 : spent > 0, date: dueDateIn(monthKey, p.due_day) };
  });
}

// Guess a bill's due day from past charges: the usual day of the month it's been
// charged over the last 6 months (needs at least 2 months of history).
export function suggestDueDay(tx, cats, c, partId = null) {
  const now = new Date();
  const thisKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  const firstPerMonth = {};
  for (const t of tx) {
    if (t.amount <= 0 || effectiveCategory(t, cats) !== c.id) continue;
    if (partId && partOf(t, c) !== partId) continue;
    const k = t.date.slice(0, 7);
    if (k >= thisKey || ym(thisKey) - ym(k) > 6) continue;
    if (!firstPerMonth[k] || t.date < firstPerMonth[k]) firstPerMonth[k] = t.date;
  }
  const days = Object.values(firstPerMonth).map((d) => Number(d.slice(8))).sort((a, b) => a - b);
  if (days.length < 2) return null;
  return { day: days[Math.floor(days.length / 2)], months: days.length };
}
