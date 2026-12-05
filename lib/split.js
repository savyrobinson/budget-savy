// Splitting one purchase across categories. Pure functions.
import { r2 } from "./budget";

// Spread the receipt's printed sales tax across the taxed items, by price.
export function allocTax(items, tax) {
  const taxed = items.filter((i) => i.taxed && i.price > 0);
  const base = taxed.reduce((s, i) => s + i.price, 0);
  let left = r2(tax || 0);
  return items.map((i) => {
    if (!i.taxed || !(i.price > 0) || !base) return { ...i, tax: 0 };
    const last = taxed[taxed.length - 1] === i;
    const t = last ? left : r2((tax * i.price) / base);
    left = r2(left - t);
    return { ...i, tax: t };
  });
}

// Each line's amount: price + its tax. Manual lines get tax at `rate` (percent);
// receipt lines carry the tax already worked out from the receipt.
export const lineAmount = (l, rate) =>
  r2((Number(l.price) || 0) + (l.tax != null ? Number(l.tax) : l.taxed ? ((Number(l.price) || 0) * (Number(rate) || 0)) / 100 : 0));

// Turn lines into category totals. The main category gets whatever's left of the purchase.
export function buildSplits(total, mainCat, lines, rate, fit = false) {
  const by = {}, names = {};
  let used = 0;
  for (const l of lines) {
    const a = lineAmount(l, rate);
    if (!l.category_id || !a) continue;
    by[l.category_id] = r2((by[l.category_id] || 0) + a);
    if ((l.name || "").trim()) (names[l.category_id] ||= []).push(l.name.trim());
    used = r2(used + a);
  }
  let rest = r2(total - used), adjusted = 0;
  // Scanned receipts can be a few cents off the charge (rounding, a misread line):
  // take a small difference off the biggest category instead of blocking the save.
  if (fit && rest < -0.01 && rest >= -2) {
    const big = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    if (big) { by[big[0]] = r2(big[1] + rest); adjusted = rest; rest = 0; }
  }
  if (rest < -0.01) return { error: `The items add up to ${(used - total).toFixed(2)} more than the purchase.`, splits: [], rest };
  if (rest > 0.004) {
    if (!mainCat) return { error: "Pick a main category for the rest of the purchase.", splits: [], rest };
    by[mainCat] = r2((by[mainCat] || 0) + rest);
  }
  const splits = Object.entries(by).filter(([, a]) => Math.abs(a) > 0.004)
    .map(([category_id, amount]) => ({ category_id, amount, ...(names[category_id] ? { items: names[category_id] } : {}) }));
  return { splits, rest, adjusted };
}
