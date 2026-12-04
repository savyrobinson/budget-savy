// Sends notifications to your phone (Web Push). Server only.
import webpush from "web-push";
import { admin } from "./supabaseAdmin";
import { suggestCategory, looksLikeTransfer } from "./budget";

let vapid = null;

// The app makes its own notification keys the first time and keeps them in the
// database, so there's nothing extra to set up in Vercel.
export async function getVapid() {
  if (vapid) return vapid;
  const db = admin();
  const { data } = await db.from("app_settings").select("value").eq("key", "vapid").maybeSingle();
  if (data?.value?.publicKey) {
    vapid = data.value;
  } else {
    const keys = webpush.generateVAPIDKeys();
    const { error } = await db.from("app_settings").insert({ key: "vapid", value: keys });
    if (error) {
      // Someone else created them at the same moment: use theirs.
      const again = await db.from("app_settings").select("value").eq("key", "vapid").maybeSingle();
      if (!again.data?.value?.publicKey) throw new Error(`Couldn't set up notifications: ${error.message}`);
      vapid = again.data.value;
    } else vapid = keys;
  }
  return vapid;
}

export async function sendToUser(userId, payload) {
  const db = admin();
  const keys = await getVapid();
  const { data: subs } = await db.from("push_subscriptions").select("*").eq("user_id", userId);
  let sent = 0;
  for (const s of subs || []) {
    try {
      await webpush.sendNotification(s.subscription, JSON.stringify(payload), {
        vapidDetails: { subject: "mailto:budget-savy@example.com", publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: 60 * 60 * 24,
      });
      sent++;
    } catch (err) {
      // The phone turned notifications off or the app was removed: forget it.
      if (err?.statusCode === 404 || err?.statusCode === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("Push failed", err?.statusCode, err?.body);
    }
  }
  return sent;
}

const money = (n) => Math.abs(n).toLocaleString("en-US", { style: "currency", currency: "USD" });

export async function getSettings(userId) {
  const { data } = await admin().from("user_settings").select("*").eq("user_id", userId).maybeSingle();
  return data || { user_id: userId, notify_purchases: true, review_reminder: true, last_reminder_at: null };
}

// Called after a sync with the transactions that are new. Only recent purchases
// get a notification, so linking an account doesn't send years of history.
export async function notifyNewTransactions(userId, rows) {
  const settings = await getSettings(userId);
  if (!settings.notify_purchases) return 0;
  const cutoff = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
  const fresh = rows.filter((t) => t.date >= cutoff && t.amount !== 0 && (!t.reviewed || t.by_rule) && !looksLikeTransfer(t));
  if (!fresh.length) return 0;

  if (fresh.length > 3) {
    return sendToUser(userId, {
      title: `${fresh.length} new purchases`,
      body: "Tap to review them.",
      url: "/?tab=activity",
      tag: "new-purchases",
    });
  }
  const { data: cats } = await admin().from("categories").select("id,name,grp,type").eq("user_id", userId);
  let sent = 0;
  for (const t of fresh) {
    const c = t.by_rule ? t.category : suggestCategory(t, cats || []);
    const name = (cats || []).find((x) => x.id === c)?.name;
    const where = t.merchant || t.description || "a purchase";
    sent += await sendToUser(userId, t.amount < 0
      ? { title: `+${money(t.amount)} from ${where}`, body: name ? `Looks like ${name}. Tap to review.` : "Tap to review.", url: `/?tx=${encodeURIComponent(t.id)}`, tag: t.id }
      : { title: `${money(t.amount)} at ${where}`, body: t.by_rule && name ? `Sorted into ${name} by your rule. Nothing to review.` : name ? `Looks like ${name}. Tap to review.` : "Tap to pick a category.", url: `/?tx=${encodeURIComponent(t.id)}`, tag: t.id });
  }
  return sent;
}
