// Section order for the Budget, Accounts and Goals pages. Your order is saved
// in user_settings.layout as { budget: [...keys], accounts: [...], goals: [...] }.
export const LAYOUT = {
  budget: [
    ["summary", "Summary"],
    ["income", "Income"],
    ["calendar", "Upcoming bills"],
    ["bills", "Bills"],
    ["funds", "Bill savings funds"],
    ["everyday", "Everyday spending"],
  ],
  accounts: [
    ["totals", "Totals"],
    ["cash", "Cash"],
    ["credit", "Credit cards"],
    ["loans", "Loans"],
    ["other", "Other accounts"],
  ],
  goals: [
    ["savings", "Your savings"],
    ["goals", "Savings goals"],
    ["funds", "Bill funds"],
    ["loans", "Loan payoff"],
  ],
};
export const PAGE_LABEL = { budget: "Budget", accounts: "Accounts", goals: "Goals" };

// Your saved order, with any new sections added at the end and old ones dropped.
export function layoutOrder(settings, page) {
  const def = LAYOUT[page].map(([k]) => k);
  const saved = (settings?.layout || {})[page];
  if (!Array.isArray(saved)) return def;
  const keep = saved.filter((k) => def.includes(k));
  return [...keep, ...def.filter((k) => !keep.includes(k))];
}

export const isDefault = (order, page) => order.join() === LAYOUT[page].map(([k]) => k).join();
