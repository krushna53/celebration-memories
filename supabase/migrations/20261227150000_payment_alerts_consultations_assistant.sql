-- Payment alert emails, paid consultations and the website assistant.
-- Every table is server-only: RLS on, no policies, service_role access.

-- One row per payment, so the owner is emailed once however many times a
-- webhook or return page confirms it (services/payment-alerts.ts).
create table public.payment_alerts (
  reference text primary key,
  item text not null,
  amount_minor integer not null check (amount_minor >= 0),
  currency text not null default 'INR',
  payer_name text,
  payer_email text,
  payer_phone text,
  details jsonb not null default '[]'::jsonb,
  admin_path text,
  note text,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);
create index payment_alerts_unsent_idx on public.payment_alerts (created_at) where sent_at is null;

-- Exactly one caller at a time gets to send an alert; a claim lapses after 5 minutes.
create function public.claim_payment_alert(target text)
returns setof public.payment_alerts
language sql security invoker set search_path = '' as $$
  update public.payment_alerts set claimed_at = now()
  where reference = target and sent_at is null
    and (claimed_at is null or claimed_at < now() - interval '5 minutes')
  returning *;
$$;

create table public.consultation_settings (
  id boolean primary key default true check (id),
  meet_link text,
  -- 0 = Sunday … 6 = Saturday, India time
  days smallint[] not null default '{1,2,3,4,5,6}' check (days <@ '{0,1,2,3,4,5,6}'::smallint[]),
  start_hour smallint not null default 11 check (start_hour between 0 and 23),
  end_hour smallint not null default 19 check (end_hour between 1 and 24),
  blocked_dates date[] not null default '{}',
  paused boolean not null default false,
  check (end_hour > start_hour)
);
insert into public.consultation_settings (id) values (true);

create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  plan text not null,
  amount_paise integer not null check (amount_paise >= 100),
  currency text not null default 'INR' check (currency = 'INR'),
  environment text not null check (environment in ('sandbox', 'production')),
  -- review = paid after the time was given away; the owner agrees a new one
  status text not null default 'pending' check (status in ('pending', 'paid', 'review', 'expired', 'completed', 'cancelled')),
  name text not null,
  email text not null,
  phone text not null,
  topic text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- the end plus a break before the next call
  blocked_until timestamptz not null,
  meet_link text,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check (ends_at > starts_at and blocked_until >= ends_at),
  constraint consultations_no_overlap exclude using gist (tstzrange(starts_at, blocked_until) with &&)
    where (status in ('pending', 'paid'))
);
create index consultations_starts_idx on public.consultations (starts_at);
create index consultations_ip_idx on public.consultations (ip_hash, created_at);

-- Embeddings of the assistant's knowledge, keyed by a hash of model + text.
-- The text itself lives in the code, so prices never go stale here.
create table public.assistant_embeddings (
  hash text primary key,
  embedding real[] not null,
  created_at timestamptz not null default now()
);

-- Rate limiting only. No messages are stored.
create table public.assistant_requests (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index assistant_requests_ip_idx on public.assistant_requests (ip_hash, created_at);
create index assistant_requests_time_idx on public.assistant_requests (created_at);

do $$
declare t text;
begin
  foreach t in array array['payment_alerts', 'consultation_settings', 'consultations', 'assistant_embeddings', 'assistant_requests'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
revoke all on function public.claim_payment_alert(text) from public, anon, authenticated;
grant execute on function public.claim_payment_alert(text) to service_role;
