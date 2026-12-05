// The connection you started most recently (last 30 minutes), for the /oauth page.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const since = new Date(Date.now() - 30 * 60e3).toISOString();
    const { data } = await admin().from("link_sessions").select("link_token").eq("user_id", user.id).gte("created_at", since)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!data) return Response.json({ error: "That bank sign-in took too long. Go back to the app and tap Link an account again." }, { status: 404 });
    return Response.json({ link_token: data.link_token });
  } catch (err) { return errorResponse(err); }
}
