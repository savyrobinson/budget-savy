// Test mode only: makes up a new purchase and sends its notification after a
// short wait, so you have time to leave the app and see it arrive.
import { requireUser, errorResponse } from "@/lib/auth";
import { admin } from "@/lib/supabaseAdmin";
import { notifyNewTransactions } from "@/lib/push";
import { PLAID_ENV } from "@/lib/config";

export const maxDuration = 30;

const FAKE = [
  ["Starbucks", 6.85, "FOOD_AND_DRINK", "FOOD_AND_DRINK_COFFEE"],
  ["Safeway", 48.12, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES"],
  ["Chevron", 52.4, "TRANSPORTATION", "TRANSPORTATION_GAS"],
  ["Target", 23.99, "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_SUPERSTORES"],
  ["Petco", 31.5, "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_PET_SUPPLIES"],
];

export async function POST(req) {
  try {
    if (PLAID_ENV !== "sandbox") return Response.json({ error: "Only available in test mode." }, { status: 400 });
    const user = await requireUser(req);
    const db = admin();
    const { data: accts } = await db.from("accounts").select("id,type").eq("user_id", user.id);
    const acct = (accts || []).find((a) => a.type === "credit") || (accts || [])[0];
    const [merchant, amount, pc, pcd] = FAKE[Math.floor(Math.random() * FAKE.length)];
    const d = new Date();
    const row = {
      id: `test-${Date.now()}`, user_id: user.id, account_id: acct?.id || null,
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      merchant, description: merchant, amount, pending: true, plaid_category: pc, plaid_category_detail: pcd,
    };
    const { error } = await db.from("transactions").insert(row);
    if (error) throw new Error(error.message);
    await new Promise((r) => setTimeout(r, 8000));
    const sent = await notifyNewTransactions(user.id, [{ ...row, reviewed: false }]);
    return Response.json({ sent, merchant, amount });
  } catch (err) { return errorResponse(err); }
}
