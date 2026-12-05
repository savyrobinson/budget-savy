// Bill reminders, sent by the daily job (about 6–7 pm Pacific).
import { admin } from "./supabaseAdmin";
import { sendToUser } from "./push";
import { monthSummary, shiftMonth } from "./budget";
import { isFundBill, dueDateIn, markSavings } from "./bills";

const money = (n) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });
const nice = (d) => new Date(d + "T12:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function localDate(tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  } catch (_) { return new Date().toISOString().slice(0, 10); }
}
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);

// Works out which reminders are due. Pure, so it can be tested.
export function dueReminders({ cats, tx, today, sent }) {
  const out = [];
  const months = [today.slice(0, 7), shiftMonth(today.slice(0, 7), 1)];
  for (const key of months) {
    const S = monthSummary(tx, cats, key);
    for (const c of S.groups.bills) {
      if (!c.remind) continue;
      const days = c.remind_days || 3;
      const consider = (date, id, title, body) => {
        if (!date) return;
        const d = daysBetween(today, date);
        if (d >= 1 && d <= days && !sent[id]) out.push({ id, date, title, body, d });
      };
      if (isFundBill(c)) {
        const f = c.fund;
        if (f.target > 0 && f.setAside < f.target * 0.95) {
          const date = dueDateIn(key, c.due_day);
          consider(date, `${c.id}:aside:${date}`, `Set aside ${money(f.target - f.setAside)} for ${c.name}`, `Toward the ${money(f.amount)} bill due ${f.due ? nice(f.due) : "soon"}`);
        }
        if (f.due && f.due.startsWith(key) && !f.ready) {
          consider(f.due, `${c.id}:bill:${f.due}`, `${c.name} (${money(f.amount)}) is due ${nice(f.due)}`, `Your fund has ${money(f.saved)} so far.`);
        }
      } else if (c.partLines) {
        for (const p of c.partLines) {
          if (!p.paid && p.amount > 0) consider(p.date, `${c.id}:${p.id}:${p.date}`, `${p.name} (${c.name}) is due ${nice(p.date)}`, `${money(p.amount)}${c.autopay ? " · autopay" : ""}`);
        }
      } else if (!c.paid && c.budget > 0) {
        const date = dueDateIn(key, c.due_day);
        consider(date, `${c.id}:${date}`, `${c.name} is due ${nice(date)}`, `${money(c.budget)}${c.autopay ? " · autopay" : ""}`);
      }
    }
  }
  return out;
}

export async function sendBillReminders(userId, settings) {
  const db = admin();
  const today = localDate(settings.timezone);
  const since = `${shiftMonth(today.slice(0, 7), -13)}-01`;
  const [{ data: cats }, { data: tx }, { data: accts }] = await Promise.all([
    db.from("categories").select("*").eq("user_id", userId).order("sort"),
    db.from("transactions").select("id,date,amount,category,reviewed,manual,plaid_category,plaid_category_detail,fund_role,bill_part,merchant,description,account_id").eq("user_id", userId).gte("date", since).limit(5000),
    db.from("accounts").select("id,type,subtype").eq("user_id", userId),
  ]);
  const sent = { ...(settings.bill_reminders || {}) };
  const list = dueReminders({ cats: cats || [], tx: markSavings(tx || [], accts), today, sent });
  if (!list.length) return 0;
  const n = list.length === 1
    ? await sendToUser(userId, { title: list[0].title, body: list[0].body, url: "/", tag: list[0].id })
    : await sendToUser(userId, { title: `${list.length} bills coming up`, body: list.map((x) => x.title).join(" · "), url: "/", tag: "bills" });
  // Remember what was sent; forget entries older than 40 days.
  list.forEach((x) => { sent[x.id] = today; });
  for (const [k, v] of Object.entries(sent)) if (daysBetween(v, today) > 40) delete sent[k];
  await db.from("user_settings").upsert({ user_id: userId, bill_reminders: sent }, { onConflict: "user_id" });
  return n;
}
