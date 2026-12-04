// Runs once a day (set in vercel.json): pulls anything the bank webhooks missed,
// keeps the free database from going to sleep, and sends a reminder if purchases
// are waiting for review. It does at most one reminder per person per day, so a
// stray call can't spam you.
import { admin } from "@/lib/supabaseAdmin";
import { syncItem } from "@/lib/sync";
import { sendToUser, getSettings } from "@/lib/push";
import { needsReview } from "@/lib/budget";
import { sendBillReminders } from "@/lib/billReminders";
import { sendMoveReminders } from "@/lib/moveReminders";
import { sendOweReminders } from "@/lib/oweReminders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req) {
  // If you add a CRON_SECRET in Vercel, only Vercel's scheduler can run this.
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });

  const db = admin();
  const { data: items } = await db.from("plaid_items").select("*");
  const users = new Set();
  for (const item of items || []) {
    users.add(item.user_id);
    try { await syncItem(item); } catch (err) { console.error("Daily sync failed", item.item_id, err?.message); }
  }
  const { data: others } = await db.from("user_settings").select("user_id");
  (others || []).forEach((r) => users.add(r.user_id));
  let reminders = 0, bills = 0;
  for (const userId of users) {
    const s = await getSettings(userId);
    try { bills += await sendBillReminders(userId, s); } catch (err) { console.error("Bill reminders failed", err?.message); }
    try { await sendMoveReminders(userId, s); } catch (err) { console.error("Move reminders failed", err?.message); }
    try { await sendOweReminders(userId, s); } catch (err) { console.error("Owe reminders failed", err?.message); }
    if (!s.review_reminder) continue;
    if (s.last_reminder_at && Date.now() - new Date(s.last_reminder_at).getTime() < 20 * 3600e3) continue;
    const since = new Date(); since.setDate(1);
    const [{ data: tx }, { data: cats }] = await Promise.all([
      db.from("transactions").select("id,date,amount,reviewed,manual,category,plaid_category,plaid_category_detail").eq("user_id", userId).eq("reviewed", false).gte("date", since.toISOString().slice(0, 10)),
      db.from("categories").select("id,grp,type").eq("user_id", userId),
    ]);
    const n = (tx || []).filter((t) => needsReview(t, cats || [])).length;
    if (!n) continue;
    reminders += await sendToUser(userId, { title: `${n} purchase${n === 1 ? "" : "s"} waiting for review`, body: "Tap to catch up. It only takes a minute.", url: "/?tab=activity", tag: "review-reminder" });
    await db.from("user_settings").upsert({ user_id: userId, last_reminder_at: new Date().toISOString() }, { onConflict: "user_id" });
  }
  return Response.json({ synced: items?.length || 0, reminders, bills });
}
