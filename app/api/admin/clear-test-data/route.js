// "Start fresh with real accounts": removes test bank data (fake transactions,
// accounts and connections, leftover decisions, merchant rules, receipt photos)
// but keeps your categories, bills, goals and settings.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";
import { plaid } from "@/lib/plaid";

export const maxDuration = 60;

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const { confirm } = await req.json().catch(() => ({}));
    if (confirm !== "CLEAR") return Response.json({ error: "Type CLEAR to confirm." }, { status: 400 });
    const db = admin(), uid = user.id;

    // Disconnect test bank logins at Plaid (ignore errors: they may already be gone).
    const { data: items } = await db.from("plaid_items").select("item_id,access_token").eq("user_id", uid);
    for (const it of items || []) { try { await plaid().itemRemove({ access_token: it.access_token }); } catch (_) {} }

    // Receipt photos
    try {
      const { data: files } = await db.storage.from("receipts").list(uid, { limit: 1000 });
      if (files?.length) await db.storage.from("receipts").remove(files.map((f) => `${uid}/${f.name}`));
    } catch (_) {}

    const steps = [
      db.from("money_moves").delete().eq("user_id", uid),
      db.from("merchant_rules").delete().eq("user_id", uid),
    ];
    for (const s of steps) await s;
    await db.from("transactions").delete().eq("user_id", uid);
    await db.from("accounts").delete().eq("user_id", uid);
    await db.from("plaid_items").delete().eq("user_id", uid);
    await db.from("link_sessions").delete().eq("user_id", uid);
    // Goals stay; loans just stop pointing at the fake account.
    await db.from("goals").update({ account_id: null }).eq("user_id", uid);
    await db.from("user_settings").update({ bill_reminders: {}, last_reminder_at: null }).eq("user_id", uid);
    return Response.json({ ok: true, removedConnections: items?.length || 0 });
  } catch (err) { return errorResponse(err); }
}
