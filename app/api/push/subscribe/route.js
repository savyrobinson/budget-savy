// Saves this phone so it can get notifications.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";
export async function POST(req) {
  try {
    const user = await requireUser(req);
    const { subscription, device } = await req.json();
    if (!subscription?.endpoint) return Response.json({ error: "Missing subscription" }, { status: 400 });
    const { error } = await admin().from("push_subscriptions")
      .upsert({ endpoint: subscription.endpoint, user_id: user.id, subscription, device: device || null }, { onConflict: "endpoint" });
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (err) { return errorResponse(err); }
}
