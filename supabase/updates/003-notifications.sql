-- Budget Savy update 3: notifications.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

-- Phones that have notifications turned on. Server only.
create table if not exists public.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  device       text,
  created_at   timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;

-- App-wide settings the server creates for itself (like the notification keys). Server only.
create table if not exists public.app_settings (
  key   text primary key,
  value jsonb not null
);
alter table public.app_settings enable row level security;

-- Your notification choices.
create table if not exists public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  notify_purchases boolean not null default true,
  review_reminder  boolean not null default true,
  last_reminder_at timestamptz
);
alter table public.user_settings enable row level security;
drop policy if exists "own settings" on public.user_settings;
create policy "own settings" on public.user_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.push_subscriptions, public.app_settings from anon, authenticated;
grant select, insert, update on public.user_settings to authenticated;
grant all on public.push_subscriptions, public.app_settings, public.user_settings to service_role;
