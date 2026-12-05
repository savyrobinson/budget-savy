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

-- Notifications (also in updates/003-notifications.sql)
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

-- Bills (also in updates/004-bills.sql)
alter table public.categories add column if not exists freq         text    not null default 'monthly';  -- monthly | 6mo | yearly
alter table public.categories add column if not exists due_day      integer;                            -- monthly bills: day of month it's due. Yearly bills: day you set money aside.
alter table public.categories add column if not exists autopay      boolean not null default false;
alter table public.categories add column if not exists remind       boolean not null default true;
alter table public.categories add column if not exists remind_days  integer not null default 3;
alter table public.categories add column if not exists bill_amount  numeric;                            -- yearly / 6-month bills: the full bill
alter table public.categories add column if not exists due_date     date;                               -- yearly / 6-month bills: next due date
alter table public.categories add column if not exists fund_start   numeric not null default 0;         -- money already saved before using the app

-- For yearly / 6-month bills: is this money set aside, or the bill itself?
alter table public.transactions add column if not exists fund_role text;  -- set_aside | bill_paid | refund

-- Reminder bookkeeping and your time zone (so reminders go out on the right day).
alter table public.user_settings add column if not exists bill_reminders jsonb not null default '{}'::jsonb;
alter table public.user_settings add column if not exists timezone text;

-- Bill parts (also in updates/005-bill-parts.sql)
alter table public.categories   add column if not exists parts     jsonb not null default '[]'::jsonb; -- [{id, name, amount, due_day, match}]
alter table public.transactions add column if not exists bill_part text;                             -- which part a charge belongs to

-- Goals, leftovers and money moves (also in updates/006-goals.sql)
-- Savings goals and loans you're paying off.
create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind          text not null check (kind in ('savings','loan')),
  name          text not null,
  target        numeric,                -- savings: goal amount
  saved_start   numeric not null default 0, -- savings: already saved before using the app
  account_id    text,                   -- linked account (a loan's balance comes from it)
  balance       numeric,                -- loan: balance if the loan isn't linked
  balance_date  date,                   -- loan: when that balance was right
  apr           numeric,                -- loan: interest rate, e.g. 7.4
  payment       numeric,                -- loan: regular monthly payment
  extra         numeric not null default 0, -- loan: extra you plan to pay each month
  sort          integer not null default 0,
  created_at    timestamptz not null default now()
);
alter table public.goals enable row level security;
drop policy if exists "own goals" on public.goals;
create policy "own goals" on public.goals for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Leftover decisions and money moves: roll over, send to a goal, or leave it.
create table if not exists public.money_moves (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month       text not null,            -- 'YYYY-MM' whose leftovers these are (or the month of a manual deposit)
  category_id uuid references public.categories(id) on delete cascade,
  amount      numeric not null,
  kind        text not null check (kind in ('rollover','goal','keep')),
  goal_id     uuid references public.goals(id) on delete cascade,
  detail      jsonb,                    -- which categories' leftovers went into this move
  status      text not null default 'done', -- goal moves: waiting → done when the bank shows the transfer
  tx_id       text,                     -- the transfer that matched
  decided_at  timestamptz not null default now(),
  notified    boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.money_moves enable row level security;
drop policy if exists "own moves" on public.money_moves;
create policy "own moves" on public.money_moves for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create index if not exists money_moves_user on public.money_moves (user_id, month);

-- A transfer can count toward a goal (savings deposit or extra loan payment).
alter table public.transactions add column if not exists goal_id uuid references public.goals(id) on delete set null;

-- How many days to wait for a planned transfer before reminding you.
alter table public.user_settings add column if not exists move_wait_days integer not null default 3;

grant select, insert, update, delete on public.goals, public.money_moves to authenticated;
grant all on public.goals, public.money_moves to service_role;

-- Splits, receipts, rules (also in updates/007-splits-receipts-rules.sql)
alter table public.transactions add column if not exists splits       jsonb;    -- [{category_id, amount}] when one purchase covers several categories
alter table public.transactions add column if not exists lines        jsonb;    -- the items behind a split (for editing)
alter table public.transactions add column if not exists tax_rate     numeric;  -- sales tax rate used for this purchase
alter table public.transactions add column if not exists receipt_path text;     -- receipt photo in storage
alter table public.transactions add column if not exists by_rule      boolean not null default false;

alter table public.user_settings add column if not exists tax_rate     numeric;              -- your standard sales tax rate, e.g. 8.1
alter table public.user_settings add column if not exists scan_enabled boolean not null default true;
alter table public.user_settings add column if not exists scan_count   integer not null default 0;
alter table public.user_settings add column if not exists scan_spent   numeric not null default 0;

-- "Always put Starbucks in Food & drinks"
create table if not exists public.merchant_rules (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  merchant    text not null,   -- lowercase store name
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (user_id, merchant)
);
alter table public.merchant_rules enable row level security;
drop policy if exists "own rules" on public.merchant_rules;
create policy "own rules" on public.merchant_rules for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.merchant_rules to authenticated;
grant all on public.merchant_rules to service_role;

-- Private storage for receipt photos. Each person can only reach their own folder.
insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict (id) do nothing;
drop policy if exists "own receipts read" on storage.objects;
create policy "own receipts read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own receipts add" on storage.objects;
create policy "own receipts add" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "own receipts remove" on storage.objects;
create policy "own receipts remove" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text);

-- Pay-me-back, work expenses, paycheck extras (also in updates/008-payback-work.sql)
-- Someone owes you part of a purchase: {who, amount, status: waiting|paid|forgiven, paid_by, since, notified}
alter table public.transactions add column if not exists iou           jsonb;
-- Money coming in that pays back a purchase (id of that purchase)
alter table public.transactions add column if not exists repay_for     text;
-- Work expenses
alter table public.transactions add column if not exists work          boolean not null default false;
alter table public.transactions add column if not exists reimb_status  text;     -- waiting | paid
alter table public.transactions add column if not exists reimbursed_by text;     -- the deposit that paid it back
alter table public.transactions add column if not exists reimb_notified boolean not null default false;
-- Paycheck extras
alter table public.transactions add column if not exists reimb_amount  numeric;  -- part of a paycheck that was reimbursement, not pay
alter table public.transactions add column if not exists bonus_amount  numeric;
alter table public.transactions add column if not exists extra_kind    text;     -- Bonus | Raise | Overtime or commission | Other

alter table public.user_settings add column if not exists iou_days  integer not null default 14;
alter table public.user_settings add column if not exists work_days integer not null default 30;
alter table public.user_settings add column if not exists pay_type  text    not null default 'salary';  -- salary | hourly

-- Go-live (also in updates/009-go-live.sql)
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

-- Loan payments (also in updates/010-loan-payments.sql)
alter table public.goals add column if not exists payments        jsonb not null default '[]'::jsonb; -- payments you entered: [{id, date, amount, kind: regular|extra}]
alter table public.goals add column if not exists pay_category_id uuid references public.categories(id) on delete set null; -- e.g. "Car payment": those charges count as loan payments

-- Manual accounts (also in updates/011-manual-accounts.sql)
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

-- 012: section order for Budget, Accounts and Goals
alter table public.user_settings add column if not exists layout jsonb not null default '{}'::jsonb;
