-- Budget Savy update 4: bills (due dates, autopay, reminders, yearly-bill funds).
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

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
