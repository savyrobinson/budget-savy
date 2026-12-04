-- Budget Savy update 6: goals, leftovers and planned money moves.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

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
