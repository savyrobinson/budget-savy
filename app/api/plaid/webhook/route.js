// Plaid calls this when there are new transactions. We check that it really came
// from Plaid, look up the bank login it's about, and sync it.
import { admin } from "@/lib/supabaseAdmin";
import { syncItem } from "@/lib/sync";
import { verifyPlaidWebhook } from "@/lib/webhookVerify";

export const maxDuration = 60;

export async function POST(req) {
  const raw = await req.text();
  let verified = false;
  try { verified = await verifyPlaidWebhook(raw, req.headers.get("plaid-verification")); } catch (err) { console.error("Webhook check failed", err?.message); }
  if (!verified) return Response.json({ error: "Not verified" }, { status: 401 });
  let body = {};
  try { body = JSON.parse(raw); } catch (_) {}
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
