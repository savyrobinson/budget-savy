// Stops notifications to this phone.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";
export async function POST(req) {
  try {
    const user = await requireUser(req);
    const { endpoint } = await req.json();
    await admin().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("user_id", user.id);
    return Response.json({ ok: true });
  } catch (err) { return errorResponse(err); }
}
