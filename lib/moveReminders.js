// Reminds you once when a planned money move hasn't shown up at your bank.
import { admin } from "./supabaseAdmin";
import { sendToUser } from "./push";

const money = (n) => Number(n).toLocaleString("en-US", { style: "currency", currency: "USD" });

export async function sendMoveReminders(userId, settings) {
  const db = admin();
  const days = settings.move_wait_days || 3;
  const before = new Date(Date.now() - days * 864e5).toISOString();
  const { data: late } = await db.from("money_moves").select("id,amount,goal_id")
    .eq("user_id", userId).eq("kind", "goal").eq("status", "waiting").eq("notified", false).lt("decided_at", before);
  if (!late?.length) return 0;
  const { data: goals } = await db.from("goals").select("id,name").eq("user_id", userId);
  const name = (id) => goals?.find((g) => g.id === id)?.name || "your goal";
  const first = late[0];
  await sendToUser(userId, late.length === 1
    ? { title: `Did you move ${money(first.amount)} to ${name(first.goal_id)}?`, body: "Your bank hasn't shown the transfer yet. Tap to wait longer, roll it over, or change the plan.", url: "/", tag: "moves" }
    : { title: `${late.length} planned money moves haven't shown up`, body: "Tap to check on them.", url: "/", tag: "moves" });
  await db.from("money_moves").update({ notified: true }).in("id", late.map((m) => m.id));
  return 1;
}
