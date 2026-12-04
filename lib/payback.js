// Someone paying you back, work expenses and paycheck extras. Pure functions.
import { r2, REPAY } from "./budget";

export const openIous = (tx) => tx.filter((t) => t.iou && t.iou.status === "waiting");
export const workWaiting = (tx) => tx.filter((t) => t.work && t.reimb_status !== "paid");
export const daysSince = (date) => Math.floor((Date.now() - new Date(date + "T12:00").getTime()) / 864e5);

// Money coming in that looks like a friend paying back what they owe:
// within $1 of their share, after the purchase, and their name in the description.
export function matchRepayments(tx) {
  const pairs = [], taken = new Set(tx.filter((t) => t.repay_for).map((t) => t.id));
  for (const p of openIous(tx)) {
    const who = String(p.iou.who || "").trim().toLowerCase().split(/\s|&/)[0];
    if (!who) continue;
    const hit = tx.find((d) => !taken.has(d.id) && d.amount < 0 && !d.reviewed && d.date >= p.date &&
      Math.abs(-d.amount - Number(p.iou.amount)) <= 1 &&
      `${d.merchant || ""} ${d.description || ""}`.toLowerCase().includes(who));
    if (hit) { taken.add(hit.id); pairs.push({ purchase: p, deposit: hit }); }
  }
  return pairs;
}

// The patch to save when a deposit pays back a purchase.
export const repayPatches = (purchase, deposit) => ({
  purchase: { iou: { ...purchase.iou, status: "paid", paid_by: deposit.id } },
  deposit: { category: REPAY, repay_for: purchase.id, reviewed: true },
});

// Your usual paycheck: the middle amount of the last 6 deposits to that income category.
export function usualPaycheck(tx, catId, excludeId) {
  const amts = tx.filter((t) => t.category === catId && t.amount < 0 && t.id !== excludeId)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
    .map((t) => -t.amount - (Number(t.reimb_amount) || 0) - (Number(t.bonus_amount) || 0))
    .sort((a, b) => a - b);
  if (amts.length < 2) return null;
  return r2(amts[Math.floor(amts.length / 2)]);
}

// A friendly reminder text to send.
export const reminderText = (t) =>
  `Hey ${t.iou.who}! Just a reminder about ${t.merchant ? `${t.merchant} on ` : ""}${new Date(t.date + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" })}. Your share was $${Number(t.iou.amount).toFixed(2)}. Thanks!`;
