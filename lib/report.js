// Trends and spending reports. Pure, rule-based (no AI, no cost).
import { monthSummary, shiftMonth, thisMonth, r2, effectiveCategory, REIMB } from "./budget";
import { rolloversFor } from "./goals";
import { isFundBill } from "./bills";

const fmt = (n) => `$${Math.round(n).toLocaleString("en-US")}`;
const WEEKS = 4.33;

export function monthStats(tx, cats, moves, key) {
  const S = monthSummary(tx, cats, key, rolloversFor(moves, key));
  const spent = r2(S.bills.spent + S.everyday.spent);
  return { key, S, earned: S.income.received, spent, kept: r2(S.income.received - spent) };
}

// Months that have any transactions, newest last (up to `n`).
export function recentMonths(tx, n = 12) {
  const now = thisMonth();
  const oldest = tx.reduce((m, t) => (t.date < m ? t.date : m), `${now}-01`).slice(0, 7);
  const out = [];
  for (let k = now; out.length < n && k >= oldest; k = shiftMonth(k, -1)) out.unshift(k);
  return out;
}

// ---------- Ideas for a category that went over ----------
function ideasFor(c, monthsTx, spent, perMonth = 1) {
  const buys = monthsTx.filter((t) => (t.share ?? t.amount) > 0);
  const n = buys.length / perMonth, avg = buys.length ? spent / buys.length : 0;
  const pct = (p, text) => ({ text, save: r2(spent * p) });
  switch (c.type) {
    case "eating_out": {
      const coffee = buys.filter((t) => t.plaid_category_detail === "FOOD_AND_DRINK_COFFEE");
      const cSpent = coffee.reduce((s, t) => s + (t.share ?? t.amount), 0) / perMonth;
      const out = [];
      if (coffee.length / perMonth >= 4) out.push({ text: `Coffee: ${Math.round(coffee.length / perMonth)} visits a month, about ${fmt(cSpent / (coffee.length / perMonth))} each. Making it at home half the time`, save: r2(cSpent / 2) });
      const meals = buys.filter((t) => t.plaid_category_detail !== "FOOD_AND_DRINK_COFFEE");
      const mSpent = meals.reduce((s, t) => s + (t.share ?? t.amount), 0) / perMonth, mN = meals.length / perMonth;
      if (mN >= 3) out.push({ text: `Eating out ${Math.round(mN)} times a month, about ${fmt(mSpent / mN)} each. One fewer time a week`, save: r2(Math.min((mSpent / mN) * WEEKS, mSpent * 0.5)) });
      return out.length ? out : [pct(0.2, "Pick one or two meals out a week ahead of time")];
    }
    case "groceries":
      return [n >= 8 ? pct(0.1, `${Math.round(n)} grocery trips a month. Planning meals and shopping once a week`) : pct(0.08, "Shopping from a list (and checking what's already at home)")];
    case "gas": return [pct(0.1, "Combining errands into fewer trips")];
    case "parking": return [pct(0.25, "Looking for free spots or a monthly pass")];
    case "pet": return [pct(0.1, "Buying food in bulk or on autoship")];
    case "subscriptions": {
      const names = [...new Set(buys.map((t) => t.merchant).filter(Boolean))];
      const biggest = buys.reduce((m, t) => Math.max(m, t.share ?? t.amount), 0);
      return [{ text: `Reviewing what you pay for${names.length ? ` (${names.slice(0, 4).join(", ")})` : ""}. Canceling one you don't use`, save: r2(biggest) }];
    }
    case "utilities": return [pct(0.08, "Small changes (thermostat a degree or two, shorter showers)")];
    case "phone": case "internet": case "insurance":
      return [pct(0.15, "Calling to ask about a cheaper plan or rate")];
    case "housing": case "loan_payment": case "income": return [];
    default: return [pct(0.15, "Waiting 24 hours before non-essential buys")];
  }
}

// Cards for categories that went over budget. Each card's savings is the larger of
// "get back to budget" and its best idea, so ideas aren't double counted.
function overCards(S, perMonth = 1) {
  const cards = [];
  for (const c of [...S.groups.everyday, ...S.groups.bills]) {
    if (isFundBill(c) || c.budget <= 0 || c.spent <= c.budget * 1.02) continue;
    const over = r2(c.spent - c.budget);
    const ideas = ideasFor(c, c.tx, c.spent, perMonth).filter((i) => i.save > 0.5);
    const best = ideas.reduce((m, i) => Math.max(m, i.save), 0);
    const bill = c.grp === "bills";
    cards.push({
      c, over, ideas, bill,
      save: r2(Math.min(c.spent, Math.max(over, best))),
      note: bill ? `${c.name} came to ${fmt(c.spent)} against ${fmt(c.budget)} planned. If that's the new normal, update the amount in Settings.` : null,
    });
  }
  return cards.sort((a, b) => b.save - a.save);
}

function wentWell(S, earned, spent) {
  const out = [];
  if (earned > 0 && spent < earned) out.push(`You spent less than you earned and kept ${fmt(earned - spent)}.`);
  const under = S.groups.everyday.filter((c) => c.budget > 0 && c.spent < c.budget).sort((a, b) => b.left - a.left).slice(0, 3);
  for (const c of under) out.push(`${c.name}: ${fmt(c.left)} under budget.`);
  const bills = S.groups.bills.filter((c) => c.budget > 0);
  if (bills.length && bills.every((c) => c.paid)) out.push(`All ${bills.length} bills paid.`);
  return out;
}

// Budget check: amounts you're consistently over or under (last 3 full months).
export function budgetCheck(tx, cats, moves, endKey) {
  const keys = [shiftMonth(endKey, -2), shiftMonth(endKey, -1), endKey];
  const stats = keys.map((k) => monthStats(tx, cats, moves, k).S);
  const rows = [];
  for (const c of cats.filter((c) => c.grp !== "income" && !isFundBill(c) && Number(c.budget) > 0)) {
    const spent = stats.map((S) => [...S.groups.bills, ...S.groups.everyday].find((x) => x.id === c.id)?.spent ?? 0);
    const avg = spent.reduce((a, b) => a + b, 0) / 3, b = Number(c.budget);
    const round5 = (x) => Math.max(5, Math.round(x / 5) * 5);
    if (spent.every((s) => s > b * 1.1)) rows.push({ c, avg, kind: "raise", to: round5(avg), text: `Usually about ${fmt(avg)}, over the ${fmt(b)} budget every month. Raise it to ${fmt(round5(avg))}, or use the ideas above to bring it down.` });
    else if (avg > 0 && spent.every((s) => s < b * 0.75)) rows.push({ c, avg, kind: "lower", to: round5(avg * 1.05), text: `Usually about ${fmt(avg)}. You could lower the ${fmt(b)} budget to ${fmt(round5(avg * 1.05))} and free up ${fmt(b - round5(avg * 1.05))} a month.` });
  }
  return rows;
}

export function monthReport(tx, cats, moves, key) {
  const { S, earned, spent, kept } = monthStats(tx, cats, moves, key);
  const cards = overCards(S);
  return { key, earned, spent, kept, well: wentWell(S, earned, spent), cards, potential: r2(cards.reduce((s, c) => s + c.save, 0)), check: budgetCheck(tx, cats, moves, key) };
}

export function yearReport(tx, cats, moves, year) {
  const now = thisMonth();
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`).filter((k) => k < now && tx.some((t) => t.date.startsWith(k)));
  if (!keys.length) return null;
  const months = keys.map((k) => monthStats(tx, cats, moves, k));
  const earned = r2(months.reduce((s, m) => s + m.earned, 0)), spent = r2(months.reduce((s, m) => s + m.spent, 0));
  // Per category across the year
  const byCat = {};
  for (const m of months) for (const c of [...m.S.groups.everyday, ...m.S.groups.bills]) {
    if (isFundBill(c) || c.budget <= 0) continue;
    const x = (byCat[c.id] ||= { c, spent: 0, budget: 0, monthsOver: 0, tx: [] });
    x.spent += c.spent; x.budget += c.budget; x.tx.push(...c.tx);
    if (c.spent > c.budget * 1.02) x.monthsOver++;
  }
  const n = keys.length;
  const cards = Object.values(byCat).filter((x) => x.spent > x.budget * 1.02).map((x) => {
    const over = r2((x.spent - x.budget) / n), ideas = ideasFor(x.c, x.tx, x.spent / n, n).filter((i) => i.save > 0.5);
    const best = ideas.reduce((m, i) => Math.max(m, i.save), 0);
    return { c: x.c, over, monthsOver: x.monthsOver, ideas, save: r2(Math.min(x.spent / n, Math.max(over, best))), total: r2(x.spent - x.budget) };
  }).sort((a, b) => b.save - a.save);
  const well = [];
  if (spent < earned) well.push(`You kept ${fmt(earned - spent)} over ${n} month${n === 1 ? "" : "s"}.`);
  Object.values(byCat).filter((x) => x.c.grp === "everyday" && x.monthsOver === 0).slice(0, 3).forEach((x) => well.push(`${x.c.name} stayed on budget every month.`));
  return { year, months: n, earned, spent, kept: r2(earned - spent), well, cards, potential: r2(cards.reduce((s, c) => s + c.save, 0)) };
}

// This year so far: pay (with extras shown separately) and spending by category.
export function yearToDate(tx, cats, moves) {
  const y = thisMonth().slice(0, 4);
  const keys = Array.from({ length: Number(thisMonth().slice(5)) }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
  const months = keys.map((k) => monthStats(tx, cats, moves, k));
  const pay = r2(months.reduce((s, m) => s + m.earned, 0));
  const inYear = tx.filter((t) => t.date.startsWith(y));
  const bonus = r2(inYear.reduce((s, t) => s + (Number(t.bonus_amount) || 0), 0));
  const reimb = r2(inYear.reduce((s, t) => s + (Number(t.reimb_amount) || 0), 0) + inYear.filter((t) => effectiveCategory(t, cats) === REIMB).reduce((s, t) => s - t.amount, 0));
  const byCat = {};
  for (const m of months) for (const c of [...m.S.groups.bills, ...m.S.groups.everyday]) byCat[c.id] = { c, spent: r2((byCat[c.id]?.spent || 0) + c.spent) };
  const cats2 = Object.values(byCat).filter((x) => x.spent > 0).sort((a, b) => b.spent - a.spent);
  const spent = r2(months.reduce((s, m) => s + m.spent, 0));
  return { year: y, pay, bonus, reimb, spent, kept: r2(pay - spent), cats: cats2, months };
}
