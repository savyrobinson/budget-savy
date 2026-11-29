-- Budget Savy update 2: budget categories.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

create table if not exists public.categories (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null,
  grp           text not null check (grp in ('income','bills','everyday')),
  budget        numeric not null default 0,
  type          text not null default 'other',
  note_required boolean not null default false,
  sort          integer not null default 0,
  created_at    timestamptz not null default now()
);
alter table public.categories enable row level security;
create index if not exists categories_user on public.categories (user_id, grp, sort);

drop policy if exists "own categories" on public.categories;
create policy "own categories" on public.categories for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.categories to authenticated;
grant all on public.categories to service_role;
