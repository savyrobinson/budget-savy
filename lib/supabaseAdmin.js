// Server-only Supabase client. Uses the secret key, so it must never be imported
// by browser code. Only API routes use it.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_SECRET_KEY } from "./config";

let client = null;
export function admin() {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error("Supabase isn't set up yet (missing URL or secret key in Vercel).");
  }
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}
