// Starts Plaid Link (the "connect your bank" window).
import { requireUser, errorResponse } from "@/lib/auth";
import { plaid, plaidMessage } from "@/lib/plaid";
import { PLAID_ENV } from "@/lib/config";

export async function POST(req) {
  try {
    const user = await requireUser(req);
    const origin = process.env.APP_URL || new URL(req.url).origin;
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
      });
      return Response.json({ link_token: data.link_token, plaidEnv: PLAID_ENV });
    } catch (err) {
      return Response.json({ error: plaidMessage(err) }, { status: 502 });
    }
  } catch (err) {
    return errorResponse(err);
  }
}
