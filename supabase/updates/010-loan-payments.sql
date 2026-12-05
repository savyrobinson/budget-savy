-- Budget Savy update 10: track payments on a loan that isn't linked.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

alter table public.goals add column if not exists payments        jsonb not null default '[]'::jsonb; -- payments you entered: [{id, date, amount, kind: regular|extra}]
alter table public.goals add column if not exists pay_category_id uuid references public.categories(id) on delete set null; -- e.g. "Car payment": those charges count as loan payments
