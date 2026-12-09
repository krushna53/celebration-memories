-- "everymoment login" from Claude: links a Claude connector session to an
-- EveryMoment account, so that person's Claude posts with THEIR OWN
-- LinkedIn (social_connections), not the site owner's.
--
-- Flow: the everymoment_login tool creates a row with a short login_code
-- for the Claude session; the person opens /claude/connect?code=…, signs in
-- on EveryMoment's own login (the password never goes through Claude) and
-- clicks Approve, which fills in user_id. `id` is a SHA-256 hash of the
-- session id Claude sends with every request, so a database leak doesn't
-- expose usable session ids. RLS on, no public policies: server code only.
create table if not exists public.claude_sessions (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  display_name text,
  login_code text unique,
  login_code_expires_at timestamptz,
  approved_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists claude_sessions_user_id_idx on public.claude_sessions (user_id);

alter table public.claude_sessions enable row level security;

comment on table public.claude_sessions is
  'Claude connector sessions approved via everymoment login (/claude/connect). Service-role access only.';
