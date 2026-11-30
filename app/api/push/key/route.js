// The public half of the notification key (safe to share).
import { getVapid } from "@/lib/push";
export const dynamic = "force-dynamic";
export async function GET() {
  try { return Response.json({ publicKey: (await getVapid()).publicKey }); }
  catch (err) { return Response.json({ error: err.message }, { status: 500 }); }
}
