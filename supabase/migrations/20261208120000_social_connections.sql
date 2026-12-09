-- Per-user social accounts (first: LinkedIn) so each signed-in host can
-- share EveryMoment pages to their OWN profile from /admin/linkedin.
--
-- One row per (user, provider). The access token is stored encrypted
-- (AES-256-GCM, key in the SOCIAL_TOKEN_KEY env var; see
-- lib/token-crypto.ts), never in plain text, and is only ever read
-- server-side through services/social-connections.ts with the service-role
-- client. Like the rest of this schema, RLS is on with no public policies:
-- authorization happens in application code.
create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('linkedin')),
  provider_member_id text not null,
  display_name text,
  access_token_enc text not null,
  scopes text,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.social_connections enable row level security;

comment on table public.social_connections is
  'Per-user social accounts for sharing pages (LinkedIn). Tokens encrypted with SOCIAL_TOKEN_KEY; service-role access only.';
