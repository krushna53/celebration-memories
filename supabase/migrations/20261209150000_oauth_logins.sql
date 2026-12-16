-- Claude "sign in once" for the EveryMoment connector (services/oauth-server.ts).
-- Login data lives in Supabase with the rest of the accounts; each user's
-- LinkedIn token lives in Firebase (services/social-connections.ts).
-- Codes and tokens are stored only as SHA-256 hashes (the `id` columns).
-- RLS on, no public policies: server code (service role) only.

create table if not exists public.oauth_clients (
  client_id text primary key,
  client_name text not null,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_codes (
  id text primary key,
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  redirect_uri text not null,
  code_challenge text not null,
  scope text not null,
  resource text,
  expires_at timestamptz not null
);

create table if not exists public.oauth_tokens (
  id text primary key,
  type text not null check (type in ('access', 'refresh')),
  client_id text not null references public.oauth_clients(client_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  scope text not null,
  resource text,
  family_id text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists oauth_tokens_family_id_idx on public.oauth_tokens (family_id);
create index if not exists oauth_tokens_user_id_idx on public.oauth_tokens (user_id);

alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_tokens enable row level security;
