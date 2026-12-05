// Setup check: says which settings are in place (never shows the values).
import { SUPABASE_URL, SUPABASE_PUBLIC_KEY, SUPABASE_SECRET_KEY, PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV, ALLOWED_EMAILS } from "@/lib/config";
import { admin } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

export async function GET() {
  const checks = {
    supabaseUrl: Boolean(SUPABASE_URL),
    supabasePublicKey: Boolean(SUPABASE_PUBLIC_KEY),
    supabaseSecretKey: Boolean(SUPABASE_SECRET_KEY),
    plaidKeys: Boolean(PLAID_CLIENT_ID && PLAID_SECRET),
    allowedEmails: ALLOWED_EMAILS.length > 0,
    database: false,
    categories: false,
    notifications: false,
    goals: false,
    extras: false,
    payback: false,
    golive: false,
    manual: false,
  };
  if (checks.supabaseUrl && checks.supabaseSecretKey) {
    try {
      const { error } = await admin().from("plaid_items").select("item_id", { head: true, count: "exact" });
      checks.database = !error;
      const c = await admin().from("categories").select("id", { head: true, count: "exact" });
      checks.categories = !c.error;
      const n = await admin().from("user_settings").select("user_id", { head: true, count: "exact" });
      checks.notifications = !n.error;
      const g = await admin().from("money_moves").select("id", { head: true, count: "exact" });
      checks.goals = !g.error;
      const x = await admin().from("merchant_rules").select("id", { head: true, count: "exact" });
      checks.extras = !x.error;
      const pb = await admin().from("transactions").select("iou", { head: true, count: "exact" });
      checks.payback = !pb.error;
      const gl = await admin().from("link_sessions").select("id", { head: true, count: "exact" });
      checks.golive = !gl.error;
      const ma = await admin().from("manual_accounts").select("id", { head: true, count: "exact" });
      checks.manual = !ma.error;
      const ly = await admin().from("user_settings").select("layout", { head: true, count: "exact" });
      checks.layout = !ly.error;
    } catch (_) {}
  }
  return Response.json({ plaidEnv: PLAID_ENV, checks, receiptScanning: Boolean(process.env.ANTHROPIC_API_KEY) });
}
