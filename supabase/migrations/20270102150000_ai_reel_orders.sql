-- Paid AI 3D wedding reels (services/ai-wedding-reels.ts). The customer has no
-- account: the order's token is their key to it. Server-only: RLS on, no policies.
create table public.ai_reel_orders (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  reel_slug text not null,
  details jsonb not null,
  amount_paise integer not null check (amount_paise >= 100),
  currency text not null default 'INR' check (currency = 'INR'),
  environment text not null check (environment in ('sandbox', 'production')),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  name text not null,
  email text not null,
  phone text not null,
  ip_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  paid_at timestamptz
);
create index ai_reel_orders_ip_idx on public.ai_reel_orders (ip_hash, created_at);

alter table public.ai_reel_orders enable row level security;
revoke all on public.ai_reel_orders from public, anon, authenticated;
grant select, insert, update, delete on public.ai_reel_orders to service_role;
