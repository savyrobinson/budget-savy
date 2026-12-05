// Budget math and category matching. Pure functions, used by the screens.
import { fundState, isFundBill, hasParts, partLines } from "./bills";

export const GROUPS = [
  { id: "income", label: "Income" },
  { id: "bills", label: "Bills" },
  { id: "everyday", label: "Everyday spending" },
];

// Category types let the app guess a category from the bank's description,
// whatever you name your categories.
export const TYPES = [
  ["income", "Income"],
  ["housing", "Mortgage or rent"],
  ["utilities", "Utilities"],
  ["internet", "Internet"],
  ["phone", "Phone"],
  ["loan_payment", "Loan payment"],
  ["insurance", "Insurance"],
  ["subscriptions", "Subscriptions"],
  ["gas", "Gas"],
  ["eating_out", "Eating out & coffee"],
  ["groceries", "Groceries"],
  ["parking", "Parking"],
  ["pet", "Pet"],
  ["misc", "Shopping & miscellaneous"],
  ["personal_care", "Personal care"],
  ["medical", "Medical"],
  ["gifts", "Gifts & donations"],
  ["travel", "Travel"],
  ["other", "Other"],
];
export const TYPE_LABEL = Object.fromEntries(TYPES);

// Starting categories for a new budget. Amounts are filled in by you in the app.
export const TEMPLATE = [
  ["Paycheck", "income", "income"],
  ["Other income", "income", "income"],
  ["Mortgage", "bills", "housing"],
  ["Utilities", "bills", "utilities"],
  ["Internet", "bills", "internet"],
  ["Car payment", "bills", "loan_payment"],
  ["Car insurance", "bills", "insurance"],
  ["Life insurance", "bills", "insurance"],
  ["Phone", "bills", "phone"],
  ["Subscriptions", "bills", "subscriptions"],
  ["Gas", "everyday", "gas"],
  ["Food & drinks", "everyday", "eating_out"],
  ["Groceries", "everyday", "groceries"],
  ["Parking", "everyday", "parking"],
  ["Pet", "everyday", "pet"],
  ["Miscellaneous", "everyday", "misc", true],
];

export const TRANSFER = "transfer";
export const SPLIT = "split"; // one purchase spread over several categories (see transactions.splits)
export const WORK = "work";   // work expense: kept out of the budget until reimbursed
export const REPAY = "repay"; // a friend paying you back: not income
export const REIMB = "reimb"; // a work reimbursement deposit: not income
export const NOT_BUDGET = new Set([TRANSFER, WORK, REPAY, REIMB]);
// What a friend still owes on a purchase (their share stays out of your budget).
export const iouOut = (t) => (t.iou && t.iou.status !== "forgiven" ? Number(t.iou.amount) || 0 : 0);

// Plaid's category → our category type
export function plaidType(t) {
  const p = t.plaid_category || "", d = t.plaid_category_detail || "";
  if (p === "INCOME") return "income";
  if (d.includes("PET")) return "pet";
  if (d === "FOOD_AND_DRINK_GROCERIES") return "groceries";
  if (p === "FOOD_AND_DRINK") return "eating_out";
  if (d === "TRANSPORTATION_GAS") return "gas";
  if (d === "TRANSPORTATION_PARKING") return "parking";
  if (d === "RENT_AND_UTILITIES_INTERNET_AND_CABLE") return "internet";
  if (d === "RENT_AND_UTILITIES_TELEPHONE") return "phone";
  if (d === "RENT_AND_UTILITIES_RENT" || d === "LOAN_PAYMENTS_MORTGAGE_PAYMENT") return "housing";
  if (p === "RENT_AND_UTILITIES") return "utilities";
  if (p === "LOAN_PAYMENTS") return "loan_payment";
  if (d === "GENERAL_SERVICES_INSURANCE") return "insurance";
  if (d === "ENTERTAINMENT_TV_AND_MOVIES" || d === "ENTERTAINMENT_MUSIC_AND_AUDIO") return "subscriptions";
  if (p === "PERSONAL_CARE") return "personal_care";
  if (p === "MEDICAL") return "medical";
  if (p === "TRAVEL") return "travel";
  if (d.includes("GIFTS") || d.includes("DONATIONS")) return "gifts";
  if (p === "GENERAL_MERCHANDISE") return "misc";
  return null;
}

// Money moving between your own accounts. Never counts as spending or income.
export function looksLikeTransfer(t) {
  const p = t.plaid_category || "", d = t.plaid_category_detail || "";
  return p === "TRANSFER_IN" || p === "TRANSFER_OUT" || d === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";
}

// The category this transaction counts toward: your choice, or the app's guess.
export function suggestCategory(t, cats) {
  if (t.manual) return null;
  if (looksLikeTransfer(t)) return TRANSFER;
  const type = plaidType(t);
  if (!type) return null;
  const pool = type === "income" ? cats.filter((c) => c.grp === "income") : cats.filter((c) => c.type === type);
  return pool[0]?.id || null;
}
export const effectiveCategory = (t, cats) =>
  t.work ? WORK
  : t.category === REPAY || t.category === REIMB ? t.category
  : t.category === SPLIT && t.splits?.length ? SPLIT
  : t.category && (t.category === TRANSFER || cats.some((c) => c.id === t.category)) ? t.category : suggestCategory(t, cats);
export const isTransfer = (t, cats) => effectiveCategory(t, cats) === TRANSFER;

// ---------- Dates ----------
export const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const monthKey = (dateStr) => dateStr.slice(0, 7);
export const thisMonth = () => monthKey(todayStr());
export function shiftMonth(key, n) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
export const daysInMonth = (key) => { const [y, m] = key.split("-").map(Number); return new Date(y, m, 0).getDate(); };
export const monthLabel = (key) => { const [y, m] = key.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" }); };

// Share of the month that has gone by (1 for past months, 0 for future ones).
export function monthElapsed(key) {
  const now = thisMonth();
  if (key < now) return 1;
  if (key > now) return 0;
  return new Date().getDate() / daysInMonth(key);
}

// ---------- Review ----------
// Only purchases from this month on need reviewing; older history is filled in automatically.
export const needsReview = (t, cats) =>
  !t.reviewed && t.date >= `${thisMonth()}-01` && !NOT_BUDGET.has(effectiveCategory(t, cats));

// ---------- Month totals ----------
export const r2 = (n) => Math.round(n * 100) / 100 || 0; // || 0 turns -0 into 0

export function monthSummary(tx, cats, key, rollovers = {}) {
  const inMonth = tx.filter((t) => monthKey(t.date) === key);
  const byCat = {};
  let uncategorized = 0;
  const uncategorizedTx = [];
  for (const t of inMonth) {
    const c = effectiveCategory(t, cats);
    if (NOT_BUDGET.has(c)) continue; // transfers, work expenses, paybacks, reimbursements
    if (c === SPLIT) {
      // A split purchase counts toward each of its categories with its share.
      const sign = t.amount < 0 ? -1 : 1;
      for (const sp of t.splits) {
        if (!cats.some((x) => x.id === sp.category_id)) { uncategorized += sign * sp.amount; continue; }
        (byCat[sp.category_id] ||= { amt: 0, tx: [] });
        byCat[sp.category_id].amt += sign * sp.amount;
        byCat[sp.category_id].tx.push({ ...t, share: sign * sp.amount, splitItems: sp.items || (t.lines?.items || []).filter((l) => l.category_id === sp.category_id && (l.name || "").trim()).map((l) => l.name.trim()) || null, splitMain: sp.category_id === t.lines?.main });
      }
      continue;
    }
    if (!c) { if (t.amount > 0) { uncategorized += t.amount; uncategorizedTx.push(t); } continue; }
    (byCat[c] ||= { amt: 0, tx: [] });
    // Your share only (a friend's share is out until they pay or you cover it),
    // and for paychecks, minus any part that was a work reimbursement.
    const amt = t.amount - iouOut(t) + (Number(t.reimb_amount) || 0);
    byCat[c].amt += amt;
    byCat[c].tx.push(amt !== t.amount ? { ...t, share: amt } : t);
  }
  const elapsed = monthElapsed(key);
  const line = (c) => {
    const raw = byCat[c.id]?.amt || 0;
    const list = byCat[c.id]?.tx || [];
    if (isFundBill(c)) {
      // Yearly / 6-month bill: this month's budget is the set-aside amount. The bill
      // itself is paid from the fund; only a shortfall counts against the month.
      const fund = fundState(c, tx, cats, key);
      const spent = r2(fund.setAside + fund.shortfall);
      return { ...c, budget: fund.target, spent, tx: list, left: r2(fund.target - spent), fund };
    }
    const amt = r2(c.grp === "income" ? -raw : raw); // income: money in is negative in Plaid
    if (hasParts(c)) {
      const parts = partLines(c, list, key);
      const budget = r2(parts.reduce((s, p) => s + p.amount, 0));
      const ro = rollovers[c.id] || 0;
      return { ...c, budget: r2(budget + ro), spent: amt, tx: list, left: r2(budget + ro - amt), partLines: parts, rollover: ro };
    }
    const ro = c.grp === "income" ? 0 : rollovers[c.id] || 0; // money rolled over from last month
    const budget = r2((Number(c.budget) || 0) + ro);
    return { ...c, budget, spent: amt, tx: list, left: r2(budget - amt), rollover: ro };
  };
  const groups = {};
  for (const g of GROUPS) groups[g.id] = cats.filter((c) => c.grp === g.id).map(line);

  const sum = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
  const income = { expected: sum(groups.income, (c) => c.budget), received: sum(groups.income, (c) => c.spent) };
  const billsPaid = (c) => c.partLines ? c.partLines.every((p) => p.paid || (p.amount === 0 && p.spent === 0))
    : c.budget > 0 ? c.spent >= c.budget * 0.95 : c.spent > 0;
  groups.bills.forEach((c) => { c.paid = billsPaid(c); });
  const realBills = groups.bills.filter((c) => c.budget > 0 || c.spent > 0); // skip $0 bills with nothing charged
  const bills = {
    total: sum(groups.bills, (c) => c.budget),
    spent: sum(groups.bills, (c) => c.spent),
    paidCount: realBills.filter(billsPaid).length,
    count: realBills.length,
  };
  const everyday = { budget: sum(groups.everyday, (c) => c.budget), spent: sum(groups.everyday, (c) => c.spent) };
  everyday.spent = r2(everyday.spent + uncategorized);
  everyday.left = r2(everyday.budget - everyday.spent);
  everyday.pctUsed = everyday.budget ? everyday.spent / everyday.budget : 0;
  everyday.expectedByNow = r2(everyday.budget * elapsed);
  everyday.pace = everyday.spent - everyday.expectedByNow; // > 0 means ahead of pace (spending faster)

  return { key, elapsed, groups, income, bills, billsPaid, everyday, uncategorized: r2(uncategorized), uncategorizedTx };
}

// A possible duplicate for a hand-entered purchase: a linked-account charge
// with the same amount within 3 days.
export function findDuplicate(tx, { amount, date, excludeId }) {
  if (!(amount > 0) || !date) return null;
  const d0 = new Date(date + "T12:00").getTime();
  return tx.find((t) => !t.manual && t.id !== excludeId && Math.abs(t.amount - amount) < 0.005 &&
    Math.abs(new Date(t.date + "T12:00").getTime() - d0) <= 3 * 864e5) || null;
}
