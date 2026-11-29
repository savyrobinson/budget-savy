// "Sync now" button: pulls the latest transactions and balances.
import { requireUser, errorResponse } from "@/lib/auth";
import { plaidMessage } from "@/lib/plaid";
import { syncUser } from "@/lib/sync";

export const maxDuration = 60;

export async function POST(req) {
  try {
    const user = await requireUser(req);
    try {
      return Response.json(await syncUser(user.id));
    } catch (err) {
      return Response.json({ error: err?.response ? plaidMessage(err) : err.message }, { status: 502 });
    }
  } catch (err) {
    return errorResponse(err);
  }
}
