-- Budget Savy update 5: bill parts (one bill line made of several bills, like Utilities).
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

alter table public.categories   add column if not exists parts     jsonb not null default '[]'::jsonb; -- [{id, name, amount, due_day, match}]
alter table public.transactions add column if not exists bill_part text;                             -- which part a charge belongs to
