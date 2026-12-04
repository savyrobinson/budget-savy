-- Budget Savy update 7: split purchases, receipt photos and scanning, merchant rules.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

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
