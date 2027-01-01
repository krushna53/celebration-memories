-- Platform admins by area (2026-12-31).
--
-- The platform owner can appoint any number of people as an "event" admin
-- (sees the event host accounts) and/or a "business" admin (sees the company
-- and vendor accounts). It is separate from admins.role, which stays
-- owner/client: a staff role gives no access to anyone's event, mailer or
-- media, only to the account list of its own area.

create table if not exists public.platform_staff (
  -- Removing someone's dashboard login removes their staff roles with it.
  admin_id uuid not null references public.admins (id) on delete cascade,
  area text not null check (area in ('event', 'business')),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (admin_id, area)
);

-- Read and written only by the server (service role), after requireOwner().
alter table public.platform_staff enable row level security;
revoke all on public.platform_staff from anon, authenticated;
grant select, insert, update, delete on public.platform_staff to service_role;

-- The account list for one area. The database itself checks the caller:
-- the owner, or staff of exactly that area.
create or replace function event_security.platform_accounts(p_area text, page_offset integer, page_size integer)
returns table(id uuid, email text, name text, kinds text[], labels text[],
              created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_area is null or p_area not in ('event', 'business') then
    raise exception 'Unknown area' using errcode = '22023';
  end if;
  if not exists (select 1 from public.admins a where a.id = auth.uid() and a.role = 'owner')
     and not exists (select 1 from public.platform_staff s where s.admin_id = auth.uid() and s.area = p_area) then
    raise exception 'You do not have access to these accounts' using errcode = '42501';
  end if;

  if p_area = 'business' then
    return query
      select u.id, u.email::text,
        coalesce(b.name, a.name, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')::text,
        array_remove(array[case when u.raw_user_meta_data->>'signup_role' = 'business_owner' then 'company' end,
                           case when b.id is not null then 'vendor' end], null)::text[],
        array(select p.display_name::text from public.business_profiles p where p.account_id = u.id order by p.created_at),
        u.created_at, u.last_sign_in_at
      from auth.users u
      left join public.admins a on a.id = u.id
      left join public.business_accounts b on b.id = u.id
      where a.role is distinct from 'owner'
        and (b.id is not null or u.raw_user_meta_data->>'signup_role' = 'business_owner')
      order by u.last_sign_in_at desc nulls last, u.created_at desc, u.id
      limit least(greatest(page_size, 1), 1000) offset greatest(page_offset, 0);
  else
    return query
      select x.id, x.email, x.name,
        array[case when cardinality(x.labels) > 0 then 'host' else 'no_event' end]::text[],
        x.labels, x.created_at, x.last_sign_in_at
      from (
        select u.id, u.email::text as email,
          coalesce(a.name, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name')::text as name,
          array(select e.honoree_name::text from public.events e
                where e.owner_user_id = u.id
                   or exists (select 1 from public.admin_event_memberships m
                              where m.event_id = e.id and m.admin_id = u.id and m.role = 'client')
                order by e.honoree_name) as labels,
          u.created_at, u.last_sign_in_at, u.raw_user_meta_data->>'signup_role' as signup_role
        from auth.users u
        left join public.admins a on a.id = u.id
        where a.role is distinct from 'owner'
      ) x
      where cardinality(x.labels) > 0 or x.signup_role = 'event_owner'
      order by x.last_sign_in_at desc nulls last, x.created_at desc, x.id
      limit least(greatest(page_size, 1), 1000) offset greatest(page_offset, 0);
  end if;
end;
$$;
revoke all on function event_security.platform_accounts(text, integer, integer) from public, anon;
grant execute on function event_security.platform_accounts(text, integer, integer) to authenticated;

create or replace function public.list_platform_accounts(p_area text, page_offset integer default 0, page_size integer default 1000)
returns table(id uuid, email text, name text, kinds text[], labels text[],
              created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from event_security.platform_accounts(p_area, page_offset, page_size);
$$;
revoke all on function public.list_platform_accounts(text, integer, integer) from public, anon;
grant execute on function public.list_platform_accounts(text, integer, integer) to authenticated;
