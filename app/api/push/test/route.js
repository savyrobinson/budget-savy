// "Send a test" button.
import { requireUser, errorResponse } from "@/lib/auth";
import { sendToUser } from "@/lib/push";
export async function POST(req) {
  try {
    const user = await requireUser(req);
    const sent = await sendToUser(user.id, { title: "$12.34 at Test Coffee Shop", body: "This is a test. Real purchases look like this.", url: "/", tag: "test" });
    return Response.json({ sent });
  } catch (err) { return errorResponse(err); }
}
