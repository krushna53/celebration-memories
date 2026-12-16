-- Run as postgres against a migrated staging or local database.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  client_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  eid uuid := gen_random_uuid();
  other_event uuid := gen_random_uuid();
  invite_id uuid;
  client_email text := client_id::text || '@example.invalid';
  old_hash text := repeat('a', 64);
  new_hash text := repeat('b', 64);
  expired_hash text := repeat('c', 64);
  version timestamptz;
  saved_version text;
  payload jsonb := jsonb_build_object(
    'honoreeName', 'Client test', 'eventTitle', 'Saved title', 'hostedBy', 'Client test',
    'startAt', now(), 'endAt', now() + interval '1 hour',
    'publicRsvpEnabled', false, 'publicMemoriesEnabled', false,
    'pageStatus', 'published', 'ownerUserId', client_id
  );
begin
  insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data, raw_app_meta_data) values
    (owner_id, owner_id::text || '@example.invalid', now(), '{}', '{}'),
    (client_id, client_email, now(), '{}', '{}'),
    (other_id, other_id::text || '@example.invalid', now(), '{}', '{}');
  insert into public.admins(id, email, name, role)
    values (owner_id, owner_id::text || '@example.invalid', 'Invitation test', 'owner');
  insert into public.events(id, slug, honoree_name, event_title, hosted_by, start_at, end_at, status, page_status, template_slug)
    values (eid, eid::text, 'Client', 'Original', 'Host', now(), now() + interval '1 hour', 'active', 'unpublished', 'punjabi-wedding'),
           (other_event, other_event::text, 'Other', 'Other', 'Host', now(), now() + interval '1 hour', 'active', 'unpublished', 'royal-gold');

  if public.issue_client_event_access(eid, client_email, old_hash, other_id, false) then
    raise exception 'Non-owner issued an invitation';
  end if;
  if not public.issue_client_event_access(eid, client_email, old_hash, owner_id, false) then
    raise exception 'Owner could not issue an invitation';
  end if;
  if not public.issue_client_event_access(other_event, client_email, expired_hash, owner_id, false) then
    raise exception 'Owner could not issue the second invitation';
  end if;
  update public.client_event_access set expires_at = now() - interval '1 second' where token_hash = expired_hash;
  if public.accept_client_event_access(expired_hash, client_id) then raise exception 'Expired token was accepted'; end if;
  if public.accept_client_event_access(old_hash, other_id) then raise exception 'Wrong email consumed the token'; end if;
  if not public.issue_client_event_access(eid, client_email, new_hash, owner_id, true) then raise exception 'Resend failed'; end if;
  if public.accept_client_event_access(old_hash, client_id) then raise exception 'Resend did not invalidate the old token'; end if;
  if not public.accept_client_event_access(new_hash, client_id) then raise exception 'Valid invite was rejected'; end if;
  if public.accept_client_event_access(new_hash, client_id) then raise exception 'Token was accepted twice'; end if;

  select updated_at into version from public.events where id = eid;
  if public.save_client_event(other_event, client_id, version, payload, null) is distinct from 'forbidden' then
    raise exception 'Unassigned event could be edited';
  end if;
  if public.save_client_event(eid, client_id, version - interval '1 second', payload, null) is not null then
    raise exception 'Stale editor overwrote the event';
  end if;
  saved_version := public.save_client_event(eid, client_id, version, payload, '{"bride":"Updated bride"}');
  if saved_version is null or saved_version = 'forbidden' then raise exception 'Assigned editor could not save'; end if;
  if not exists(select 1 from public.events where id = eid and event_title = 'Saved title' and page_status = 'unpublished'
    and owner_user_id is null and design_config->>'bride' = 'Updated bride' and updated_at = saved_version::timestamptz) then
    raise exception 'Save changed protected fields or failed to update editable content';
  end if;
  if exists(select 1 from public.admins where id = client_id) then raise exception 'Editor became an admin'; end if;
  select id into invite_id from public.client_event_access where event_id = eid and email = client_email;
  if not public.revoke_client_event_access(eid, invite_id, owner_id) then raise exception 'Revocation failed'; end if;
  if public.save_client_event(eid, client_id, saved_version::timestamptz, payload, null) is distinct from 'forbidden' then
    raise exception 'Revoked editor could still save';
  end if;

  if has_table_privilege('authenticated','public.client_event_access','SELECT')
    or has_table_privilege('anon','public.client_event_activity','SELECT')
    or has_function_privilege('anon','public.accept_client_event_access(text,uuid)','EXECUTE')
    or has_function_privilege('authenticated','public.save_client_event(uuid,uuid,timestamptz,jsonb,jsonb)','EXECUTE') then
    raise exception 'Client can bypass server verification';
  end if;
end $$;
rollback;
select 'PASS: identity, invitation rotation, expiry, one-time acceptance, edit scope, revocation and grants' as result;
