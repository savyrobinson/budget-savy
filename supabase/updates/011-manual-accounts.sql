-- Budget Savy update 11: accounts you add by hand (not linked through Plaid).
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

create table if not exists public.manual_accounts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null,
  type       text not null check (type in ('depository','credit','other')),
  balance    numeric not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.manual_accounts enable row level security;
drop policy if exists "own manual accounts" on public.manual_accounts;
create policy "own manual accounts" on public.manual_accounts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.manual_accounts to authenticated;
grant all on public.manual_accounts to service_role;
