// One reminder each: a friend who hasn't paid you back, and work expenses not reimbursed.
import { admin } from "./supabaseAdmin";
import { sendToUser } from "./push";

const money = (n) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const ago = (d) => (Date.now() - new Date(String(d).slice(0, 10) + "T12:00").getTime()) / 864e5;

export async function sendOweReminders(userId, settings) {
  const db = admin();
  const { data: rows } = await db.from("transactions").select("id,date,merchant,description,amount,iou,work,reimb_status,reimb_notified")
    .eq("user_id", userId).or("iou.not.is.null,work.eq.true");
  let n = 0;
  for (const t of rows || []) {
    if (t.iou?.status === "waiting" && !t.iou.notified && ago(t.iou.since || t.date) >= (settings.iou_days || 14)) {
      n += await sendToUser(userId, { title: `${t.iou.who} hasn't paid you back yet`, body: `${money(t.iou.amount)} for ${t.merchant || "a purchase"}. Tap to send a friendly reminder.`, url: "/", tag: `iou-${t.id}` });
      await db.from("transactions").update({ iou: { ...t.iou, notified: true } }).eq("id", t.id);
    }
    if (t.work && t.reimb_status !== "paid" && !t.reimb_notified && ago(t.date) >= (settings.work_days || 30)) {
      n += await sendToUser(userId, { title: `Still waiting on ${money(t.amount)} from work`, body: `${t.merchant || t.description || "A work expense"} hasn't been reimbursed. Worth checking with payroll.`, url: "/", tag: `work-${t.id}` });
      await db.from("transactions").update({ reimb_notified: true }).eq("id", t.id);
    }
  }
  return n;
}
