-- Budget Savy update 8: someone's paying me back, work expenses, paycheck extras.
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run again.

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
