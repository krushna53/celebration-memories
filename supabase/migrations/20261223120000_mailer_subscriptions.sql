-- Event Mailer monthly plans (lib/mailer/plans.ts). Renewal is manual: each
-- paid order adds 30 days to the account's period, after any days still left.
-- The server (service role) does every write; customers may read their own rows.

-- One row per Business Owner account (= the Mailer tenant, admins.id).
create table public.mailer_subscriptions (
 user_id uuid primary key references auth.users(id) on delete cascade,
 plan text not null check (plan in ('starter','growth','business')),
 is_trial boolean not null default false,
 period_end timestamptz not null,
 reminder_sent_for timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.mailer_subscriptions enable row level security;
revoke all on public.mailer_subscriptions from anon, authenticated;
grant select on public.mailer_subscriptions to authenticated;
grant all on public.mailer_subscriptions to service_role;
create policy own_mailer_subscription on public.mailer_subscriptions for select to authenticated using (user_id = (select auth.uid()));

-- Each checkout. A pending order per (user, plan, environment) is reused on retry.
create table public.mailer_subscription_orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 plan text not null check (plan in ('starter','growth','business')),
 amount_paise integer not null check (amount_paise > 0),
 currency text not null default 'INR' check (currency = 'INR'),
 environment text not null check (environment in ('sandbox','production')),
 status text not null default 'pending' check (status in ('pending','paid','expired')),
 customer_phone text not null,
 created_at timestamptz not null default now(),
 paid_at timestamptz,
 period_start timestamptz,
 period_end timestamptz
);
create index mailer_subscription_orders_user_idx on public.mailer_subscription_orders(user_id, created_at desc);
create unique index mailer_subscription_orders_pending_idx on public.mailer_subscription_orders(user_id, plan, environment) where status = 'pending';
alter table public.mailer_subscription_orders enable row level security;
revoke all on public.mailer_subscription_orders from anon, authenticated;
grant select on public.mailer_subscription_orders to authenticated;
grant all on public.mailer_subscription_orders to service_role;
create policy own_mailer_orders on public.mailer_subscription_orders for select to authenticated using (user_id = (select auth.uid()));

-- Emails sent per account per calendar month ("YYYY-MM", India time).
create table public.mailer_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 month text not null check (month ~ '^\d{4}-\d{2}$'),
 emails integer not null default 0 check (emails >= 0),
 primary key (user_id, month)
);
alter table public.mailer_usage enable row level security;
revoke all on public.mailer_usage from anon, authenticated;
grant select on public.mailer_usage to authenticated;
grant all on public.mailer_usage to service_role;
create policy own_mailer_usage on public.mailer_usage for select to authenticated using (user_id = (select auth.uid()));

-- Idempotent fulfilment. Values must come from a fresh Cashfree order lookup,
-- never the browser. A sandbox payment marks the order paid but only extends
-- the plan when grant_sandbox is true (local testing).
create function public.confirm_mailer_order(oid uuid, verified_amount integer, verified_currency text, verified_environment text, grant_sandbox boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare o public.mailer_subscription_orders; s public.mailer_subscriptions; start_at timestamptz; end_at timestamptz;
begin
 select * into o from public.mailer_subscription_orders where id = oid for update;
 if not found then raise exception 'Order not found'; end if;
 if o.amount_paise <> verified_amount or o.currency <> verified_currency or o.environment <> verified_environment then raise exception 'Payment mismatch'; end if;
 if o.status = 'paid' then return; end if;
 if o.environment = 'sandbox' and not grant_sandbox then
  update public.mailer_subscription_orders set status = 'paid', paid_at = now() where id = oid;
  return;
 end if;
 select * into s from public.mailer_subscriptions where user_id = o.user_id for update;
 -- Paid days stack after a paid period still running; a trial's leftover days are not carried over.
 start_at := case when found and not s.is_trial and s.period_end > now() then s.period_end else now() end;
 end_at := start_at + interval '30 days';
 insert into public.mailer_subscriptions (user_id, plan, is_trial, period_end, reminder_sent_for, updated_at)
  values (o.user_id, o.plan, false, end_at, null, now())
  on conflict (user_id) do update set plan = excluded.plan, is_trial = false, period_end = excluded.period_end, reminder_sent_for = null, updated_at = now();
 update public.mailer_subscription_orders set status = 'paid', paid_at = now(), period_start = start_at, period_end = end_at where id = oid;
end; $$;
revoke all on function public.confirm_mailer_order(uuid, integer, text, text, boolean) from public, anon, authenticated;
grant execute on function public.confirm_mailer_order(uuid, integer, text, text, boolean) to service_role;

-- Adds sent emails to this month's count (atomic, creates the row on first use).
create function public.add_mailer_usage(uid uuid, usage_month text, sent integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare total integer;
begin
 if sent <= 0 then
  select coalesce((select emails from public.mailer_usage where user_id = uid and month = usage_month), 0) into total;
  return total;
 end if;
 insert into public.mailer_usage (user_id, month, emails) values (uid, usage_month, sent)
  on conflict (user_id, month) do update set emails = public.mailer_usage.emails + excluded.emails
  returning emails into total;
 return total;
end; $$;
revoke all on function public.add_mailer_usage(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.add_mailer_usage(uuid, text, integer) to service_role;
