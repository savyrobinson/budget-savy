-- Budget Savy update 9: getting ready for real accounts.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

-- Bank sign-ins that leave the app (Chase and other big banks) come back to /oauth.
-- The server remembers the connection you started so it can finish it there. Server only.
create table if not exists public.link_sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  link_token text not null,
  created_at timestamptz not null default now()
);
alter table public.link_sessions enable row level security;
revoke all on public.link_sessions from anon, authenticated;
grant all on public.link_sessions to service_role;
