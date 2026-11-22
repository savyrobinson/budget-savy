// Reads settings from Vercel's Environment Variables.
// Several names are accepted for the Supabase keys so either the old or the new
// Supabase key style works.
export const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "";

export const SUPABASE_PUBLIC_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "";

export const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";

export const PLAID_CLIENT_ID = process.env.PLAID_CLIENT_ID || "";
export const PLAID_SECRET = process.env.PLAID_SECRET || "";
export const PLAID_ENV = (process.env.PLAID_ENV || "sandbox").toLowerCase();

// Comma-separated list of emails allowed to use this copy of the app.
export const ALLOWED_EMAILS = (process.env.ALLOWED_EMAILS || "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);
