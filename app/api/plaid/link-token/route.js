// Starts Plaid Link (the "connect your bank" window).
import { requireUser, errorResponse } from "@/lib/auth";
import { plaid, plaidMessage } from "@/lib/plaid";
import { admin } from "@/lib/supabaseAdmin";
import { PLAID_ENV } from "@/lib/config";

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const origin = process.env.APP_URL || new URL(req.url).origin;
    // Big banks (Chase, Bank of America…) sign you in on their own site, then send
    // you back to this address. It must also be listed in Plaid's dashboard under
    // Allowed redirect URIs. Leave PLAID_REDIRECT_URI unset to skip it.
    const redirect = process.env.PLAID_REDIRECT_URI || null;
    try {
      const { data } = await plaid().linkTokenCreate({
        user: { client_user_id: user.id },
        client_name: "Budget Savy",
        products: ["transactions"],
        // Ask for 2 years of history up front. This can't be extended later.
        transactions: { days_requested: 730 },
        country_codes: ["US"],
        language: "en",
        webhook: `${origin}/api/plaid/webhook`,
        ...(redirect ? { redirect_uri: redirect } : {}),
      });
      // Remember it so the /oauth page can finish the connection, even if the
      // bank sends you back to Safari instead of the app.
      try { await admin().from("link_sessions").insert({ user_id: user.id, link_token: data.link_token }); } catch (_) {}
      return Response.json({ link_token: data.link_token, plaidEnv: PLAID_ENV, redirect: !!redirect });
    } catch (err) {
      return Response.json({ error: plaidMessage(err) }, { status: 502 });
    }
  } catch (err) {
    return errorResponse(err);
  }
}
