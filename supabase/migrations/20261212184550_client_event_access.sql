create table public.client_event_access (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  email text not null check (email = lower(btrim(email))),
  token_hash text unique check (token_hash ~ '^[a-f0-9]{64}$'),
  invited_by uuid references auth.users(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  last_saved_at timestamptz,
  unique (event_id, email)
);

create index client_event_access_active_user on public.client_event_access(user_id, event_id)
  where accepted_at is not null and revoked_at is null;

create table public.client_event_activity (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events(id) on delete cascade,
  access_id uuid not null references public.client_event_access(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('invited', 'resent', 'accepted', 'revoked', 'saved')),
  created_at timestamptz not null default now()
);
create index client_event_activity_recent on public.client_event_activity(event_id, created_at desc);

alter table public.client_event_access enable row level security;
alter table public.client_event_activity enable row level security;
revoke all on public.client_event_access, public.client_event_activity from public, anon, authenticated;
grant select on public.client_event_access, public.client_event_activity to service_role;

create function public.issue_client_event_access(target_event uuid, target_email text, digest text, actor uuid, is_resend boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare access_row public.client_event_access;
begin
  if not exists(select 1 from public.admins where id = actor and role = 'owner') then return false; end if;
  if not exists(select 1 from public.events where id = target_event and status = 'active') then return false; end if;
  if is_resend then
    update public.client_event_access set token_hash = digest, issued_at = now(),
      expires_at = now() + interval '24 hours', invited_by = actor
    where event_id = target_event and email = target_email and accepted_at is null and revoked_at is null
    returning * into access_row;
  else
    insert into public.client_event_access(event_id, email, token_hash, invited_by, expires_at)
    values (target_event, target_email, digest, actor, now() + interval '24 hours')
    on conflict (event_id, email) do update set
      token_hash = excluded.token_hash, invited_by = actor, issued_at = now(), expires_at = excluded.expires_at,
      revoked_at = null, accepted_at = null, user_id = null, last_saved_at = null
    where client_event_access.revoked_at is not null
    returning * into access_row;
  end if;
  if not found then return false; end if;
  insert into public.client_event_activity(event_id, access_id, actor_id, action)
  values (target_event, access_row.id, actor, case when is_resend then 'resent' else 'invited' end);
  return true;
end $$;

create function public.accept_client_event_access(digest text, actor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare access_row public.client_event_access;
begin
  update public.client_event_access a set token_hash = null, accepted_at = clock_timestamp(), user_id = actor
  from auth.users u, public.events e
  where a.token_hash = digest and a.revoked_at is null and a.accepted_at is null
    and a.expires_at > clock_timestamp() and u.id = actor and lower(u.email) = a.email
    and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
    and e.id = a.event_id and e.status = 'active'
  returning a.* into access_row;
  if not found then return false; end if;
  insert into public.client_event_activity(event_id, access_id, actor_id, action)
  values (access_row.event_id, access_row.id, actor, 'accepted');
  return true;
end $$;

create function public.revoke_client_event_access(target_event uuid, target_access uuid, actor uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.admins where id = actor and role = 'owner') then return false; end if;
  update public.client_event_access set revoked_at = now(), token_hash = null
  where id = target_access and event_id = target_event and revoked_at is null;
  if not found then return false; end if;
  insert into public.client_event_activity(event_id, access_id, actor_id, action)
  values (target_event, target_access, actor, 'revoked');
  return true;
end $$;

create function public.save_client_event(target_event uuid, actor uuid, version timestamptz, content jsonb, wedding jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  access_row public.client_event_access;
  saved_at timestamptz;
begin
  select a.* into access_row from public.client_event_access a
  join auth.users u on u.id = a.user_id and lower(u.email) = a.email
  where a.event_id = target_event and a.user_id = actor and a.accepted_at is not null
    and a.revoked_at is null and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)
  order by a.accepted_at desc limit 1 for update of a;
  if not found then return 'forbidden'; end if;

  update public.events set
    honoree_name = content->>'honoreeName', event_title = content->>'eventTitle', hosted_by = content->>'hostedBy',
    venue_name = content->>'venueName', venue_address = content->>'venueAddress', maps_url = content->>'mapsUrl',
    short_description = content->>'shortDescription', dress_code = content->>'dressCode',
    additional_notes = content->>'additionalNotes', wish_message = content->>'wishMessage',
    start_at = (content->>'startAt')::timestamptz, end_at = (content->>'endAt')::timestamptz,
    public_rsvp_enabled = (content->>'publicRsvpEnabled')::boolean,
    public_memories_enabled = (content->>'publicMemoriesEnabled')::boolean,
    design_config = case when template_slug = 'punjabi-wedding' and wedding is not null
      then coalesce(design_config, '{}'::jsonb) || wedding else design_config end
  where id = target_event and status = 'active' and updated_at = version
  returning updated_at into saved_at;
  if not found then return null; end if;

  update public.client_event_access set last_saved_at = now() where id = access_row.id;
  insert into public.client_event_activity(event_id, access_id, actor_id, action)
  values (target_event, access_row.id, actor, 'saved');
  return pg_catalog.to_jsonb(saved_at) #>> '{}';
end $$;

revoke all on function public.issue_client_event_access(uuid,text,text,uuid,boolean),
  public.accept_client_event_access(text,uuid), public.revoke_client_event_access(uuid,uuid,uuid),
  public.save_client_event(uuid,uuid,timestamptz,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.issue_client_event_access(uuid,text,text,uuid,boolean),
  public.accept_client_event_access(text,uuid), public.revoke_client_event_access(uuid,uuid,uuid),
  public.save_client_event(uuid,uuid,timestamptz,jsonb,jsonb) to service_role;
