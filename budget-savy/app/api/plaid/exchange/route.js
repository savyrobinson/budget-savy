// Saves a newly linked bank login and pulls its first batch of data.
import { requireUser, errorResponse } from "@/lib/auth";
import { plaid, plaidMessage } from "@/lib/plaid";
import { admin } from "@/lib/supabaseAdmin";
import { syncItem } from "@/lib/sync";

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const { public_token, institution } = await req.json();
    if (!public_token) return Response.json({ error: "Missing public_token" }, { status: 400 });
    try {
      const { data } = await plaid().itemPublicTokenExchange({ public_token });
      const item = {
        user_id: user.id,
        item_id: data.item_id,
        access_token: data.access_token,
        institution_name: institution?.name || null,
        institution_id: institution?.institution_id || null,
      };
      const { error } = await admin().from("plaid_items").upsert(item, { onConflict: "item_id" });
      if (error) throw new Error(`Saving the connection failed: ${error.message}`);
      let result = null;
      try {
        result = await syncItem({ ...item, cursor: null });
      } catch (_) {
        // New connections sometimes aren't ready yet; the webhook or "Sync now" will catch up.
      }
      return Response.json({ ok: true, result });
    } catch (err) {
      return Response.json({ error: err?.response ? plaidMessage(err) : err.message }, { status: 502 });
    }
  } catch (err) {
    return errorResponse(err);
  }
}
