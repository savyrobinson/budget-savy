// Checks the signed-in user on every API call.
import { admin } from "./supabaseAdmin";
import { ALLOWED_EMAILS } from "./config";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function requireUser(req) {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Please sign in.");
  const { data, error } = await admin().auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, "Your sign-in expired. Please sign in again.");
  const email = (data.user.email || "").toLowerCase();
  if (ALLOWED_EMAILS.length && !ALLOWED_EMAILS.includes(email)) {
    throw new HttpError(403, "This email isn't allowed to use this copy of Budget Savy.");
  }
  return data.user;
}

export function errorResponse(err) {
  const status = err instanceof HttpError ? err.status : 500;
  return Response.json({ error: err?.message || "Something went wrong." }, { status });
}
