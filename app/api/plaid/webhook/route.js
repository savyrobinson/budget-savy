// Plaid calls this when there are new transactions. We look up the login it's
// about and sync it. (A fake call can only trigger a harmless extra sync, since
// the data always comes from Plaid using our own stored key.)
import { admin } from "@/lib/supabaseAdmin";
import { syncItem } from "@/lib/sync";

export const maxDuration = 60;

export async function POST(req) {
  let body = {};
  try { body = await req.json(); } catch (_) {}
  const { webhook_type, webhook_code, item_id } = body;
  if (webhook_type === "TRANSACTIONS" && item_id &&
      ["SYNC_UPDATES_AVAILABLE", "INITIAL_UPDATE", "HISTORICAL_UPDATE", "DEFAULT_UPDATE"].includes(webhook_code)) {
    const { data: item } = await admin().from("plaid_items").select("*").eq("item_id", item_id).maybeSingle();
    if (item) {
      try { await syncItem(item); } catch (err) { console.error("Webhook sync failed", err?.message); }
    }
  }
  if (webhook_type === "ITEM" && item_id) {
    // e.g. the bank needs you to sign in again. Shown in the app later.
    await admin().from("plaid_items").update({ status: webhook_code }).eq("item_id", item_id);
  }
  return Response.json({ received: true });
}
