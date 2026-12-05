-- Update 17: your section order for the Budget, Accounts and Goals pages.
alter table public.user_settings add column if not exists layout jsonb not null default '{}'::jsonb;
