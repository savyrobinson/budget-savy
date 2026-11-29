-- Budget Savy database setup.
-- Paste all of this into Supabase → SQL Editor → New query, then click Run.
-- Safe to run again: it only creates what's missing.

-- Linked bank logins. Holds Plaid's access keys, so ONLY the server can read it
-- (Row Level Security on, with no rules that let the app read it directly).
create table if not exists public.plaid_items (
  item_id          text primary key,
  user_id          uuid not null references auth.users(id) on delete cascade,
  access_token     text not null,
  institution_id   text,
  institution_name text,
  cursor           text,
  status           text,
  last_synced_at   timestamptz,
  created_at       timestamptz not null default now()
);
alter table public.plaid_items enable row level security;

-- Accounts and balances (checking, savings, cards, loans).
create table if not exists public.accounts (
  id                text primary key,             -- Plaid account_id
  user_id           uuid not null references auth.users(id) on delete cascade,
  item_id           text references public.plaid_items(item_id) on delete cascade,
  institution_name  text,
  name              text,
  official_name     text,
  nickname          text,
  mask              text,
  type              text,
  subtype           text,
  current_balance   numeric,
  available_balance numeric,
  credit_limit      numeric,
  updated_at        timestamptz not null default now()
);
alter table public.accounts enable row level security;

-- Every purchase, payment, paycheck and transfer.
-- amount: positive = money out, negative = money in (Plaid's convention).
create table if not exists public.transactions (
  id                    text primary key default gen_random_uuid()::text,
  user_id               uuid not null references auth.users(id) on delete cascade,
  account_id            text references public.accounts(id) on delete set null,
  date                  date not null,
  posted_date           date,
  merchant              text,
  description           text,
  amount                numeric not null,
  pending               boolean not null default false,
  plaid_category        text,
  plaid_category_detail text,
  logo_url              text,
  category              text,
  note                  text,
  reviewed              boolean not null default false,
  manual                boolean not null default false,
  paid_with             text,
  created_at            timestamptz not null default now()
);
alter table public.transactions enable row level security;
create index if not exists transactions_user_date on public.transactions (user_id, date desc);

-- Rules: each person sees and changes only their own rows.
drop policy if exists "own accounts read" on public.accounts;
create policy "own accounts read" on public.accounts for select to authenticated using (user_id = auth.uid());
drop policy if exists "own accounts update" on public.accounts;
create policy "own accounts update" on public.accounts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "own transactions read" on public.transactions;
create policy "own transactions read" on public.transactions for select to authenticated using (user_id = auth.uid());
drop policy if exists "own transactions add" on public.transactions;
create policy "own transactions add" on public.transactions for insert to authenticated with check (user_id = auth.uid() and manual = true);
drop policy if exists "own transactions update" on public.transactions;
create policy "own transactions update" on public.transactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own manual transactions delete" on public.transactions;
create policy "own manual transactions delete" on public.transactions for delete to authenticated using (user_id = auth.uid() and manual = true);

grant select, update on public.accounts to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
revoke all on public.plaid_items from anon, authenticated;
grant all on public.plaid_items, public.accounts, public.transactions to service_role;

-- Budget categories (also in updates/002-categories.sql)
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
