-- Editing window for events customers publish themselves (wizard events and guided weddings).
-- events.editable_until: null = unlimited (every event live before this change, and events the
-- platform creates); otherwise page content may be edited until then. After it passes, a ₹100
-- "edit" order (wedding_publication_orders.kind = 'edit') reopens editing for unlock_days.
-- The platform owner sets the defaults, a global free period, and per-event dates at /admin/editing.

alter table public.events
  add column editable_until timestamptz,
  add column wedding_names_changed_at timestamptz;

create table public.event_edit_settings (
  id boolean primary key default true check (id),
  default_days integer not null default 7 check (default_days between 1 and 365),
  unlock_days integer not null default 7 check (unlock_days between 1 and 365),
  -- While today (India time) is within this range, editing is free for every event.
  free_from date,
  free_until date,
  updated_at timestamptz not null default now(),
  check (free_from is null or free_until is null or free_from <= free_until)
);
insert into public.event_edit_settings default values;
alter table public.event_edit_settings enable row level security;

-- A wizard draft going live (Stripe, Razorpay, CCAvenue or a promo code) starts its free window.
create function public.start_event_edit_window()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if old.status = 'draft' and new.status = 'active' and new.editable_until is null then
    new.editable_until := now() + make_interval(days => (select default_days from public.event_edit_settings where id));
  end if;
  return new;
end $$;
create trigger events_start_edit_window before update of status on public.events
  for each row execute function public.start_event_edit_window();

alter table public.wedding_publication_orders
  add column kind text not null default 'publish' check (kind in ('publish','edit'));

-- Only one paid publication per invitation; paid edit unlocks may repeat.
drop index public.wedding_publication_paid_guided;
create unique index wedding_publication_paid_guided
  on public.wedding_publication_orders(event_id)
  where guided_review and status = 'paid' and kind = 'publish';

create or replace function public.confirm_guided_wedding_payment(target uuid)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare purchase public.wedding_publication_orders;
begin
  select * into purchase from public.wedding_publication_orders
    where id = target and guided_review and kind = 'publish' for update;
  if not found then return null; end if;
  if purchase.status in ('paid','review') then return purchase.status; end if;
  perform 1 from public.events
    where id = purchase.event_id and owner_user_id = purchase.user_id and guided_wedding
    for update;
  if not found or exists (
    select 1 from public.wedding_publication_orders
      where event_id = purchase.event_id and id <> target and guided_review and kind = 'publish' and status = 'paid'
  ) then
    update public.wedding_publication_orders set status = 'review' where id = target;
    return 'review';
  end if;
  update public.wedding_publication_orders set status = 'paid' where id = target;
  return 'paid';
end $$;

-- A paid unlock reopens editing from now (or extends a window that is still open).
-- The payer must own the event (guided weddings) or host it (wizard events).
create function public.confirm_event_edit_payment(target uuid)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare purchase public.wedding_publication_orders;
begin
  select * into purchase from public.wedding_publication_orders where id = target and kind = 'edit' for update;
  if not found then return null; end if;
  if purchase.status in ('paid','review') then return purchase.status; end if;
  update public.events e
    set editable_until = greatest(coalesce(e.editable_until, now()), now())
      + make_interval(days => (select unlock_days from public.event_edit_settings where id))
    where e.id = purchase.event_id and e.status = 'active'
      and (e.owner_user_id = purchase.user_id or exists (
        select 1 from public.admin_event_memberships m where m.event_id = e.id and m.admin_id = purchase.user_id));
  if not found then
    update public.wedding_publication_orders set status = 'review' where id = target;
    return 'review';
  end if;
  update public.wedding_publication_orders set status = 'paid' where id = target;
  return 'paid';
end $$;
revoke all on function public.confirm_event_edit_payment(uuid) from public, anon, authenticated;
grant execute on function public.confirm_event_edit_payment(uuid) to service_role;

-- Publishing a guided wedding now also opens its free editing window.
drop function public.publish_guided_wedding(uuid, uuid, timestamptz, text);
create function public.publish_guided_wedding(target uuid, actor uuid, expected_version timestamptz, new_slug text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.events e
  set status = 'active', page_status = 'published', draft_token = null, viewing_access = 'public', slug = new_slug,
    editable_until = now() + make_interval(days => (select default_days from public.event_edit_settings where id))
  where e.id = target and e.guided_wedding and e.owner_user_id = actor and e.status = 'draft'
    and e.updated_at = expected_version
    and new_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(new_slug) between 3 and 80
    and e.honoree_name <> '' and e.event_title <> ''
    and coalesce(e.design_config->>'bride','') <> '' and coalesce(e.design_config->>'groom','') <> ''
    and exists (
      select 1 from public.wedding_publication_orders p
      where p.event_id = target and p.user_id = actor and p.guided_review and p.kind = 'publish' and p.status = 'paid'
    );
  return found;
end $$;
revoke all on function public.publish_guided_wedding(uuid, uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.publish_guided_wedding(uuid, uuid, timestamptz, text) to service_role;

-- Guided weddings published before this window existed get the default one from today.
update public.events set editable_until = now() + interval '7 days'
  where guided_wedding and status = 'active' and editable_until is null;
