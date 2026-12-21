alter table public.events
  add column guided_wedding boolean not null default false,
  add column wedding_tour_completed boolean not null default false;

alter table public.wedding_publication_orders
  add column guided_review boolean not null default false,
  drop constraint wedding_publication_orders_status_check,
  add constraint wedding_publication_orders_status_check
    check (status in ('pending','paid','published','review','expired'));

create unique index wedding_publication_paid_guided
  on public.wedding_publication_orders(event_id)
  where guided_review and status = 'paid';

-- A confirmed guided order unlocks review. It never changes the event's visibility.
create function public.confirm_guided_wedding_payment(target uuid)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare purchase public.wedding_publication_orders;
begin
  select * into purchase from public.wedding_publication_orders
    where id = target and guided_review for update;
  if not found then return null; end if;
  if purchase.status in ('paid','review') then return purchase.status; end if;
  perform 1 from public.events
    where id = purchase.event_id and owner_user_id = purchase.user_id and guided_wedding
    for update;
  if not found or exists (
    select 1 from public.wedding_publication_orders
      where event_id = purchase.event_id and id <> target and guided_review and status = 'paid'
  ) then
    update public.wedding_publication_orders set status = 'review' where id = target;
    return 'review';
  end if;
  update public.wedding_publication_orders set status = 'paid' where id = target;
  return 'paid';
end $$;
revoke all on function public.confirm_guided_wedding_payment(uuid) from public, anon, authenticated;
grant execute on function public.confirm_guided_wedding_payment(uuid) to service_role;

-- Publishing also sets the web address the couple chose after paying (a taken slug raises unique_violation).
create function public.publish_guided_wedding(target uuid, actor uuid, expected_version timestamptz, new_slug text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.events e
  set status = 'active', page_status = 'published', draft_token = null, viewing_access = 'public', slug = new_slug
  where e.id = target and e.guided_wedding and e.owner_user_id = actor and e.status = 'draft'
    and e.updated_at = expected_version
    and new_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(new_slug) between 3 and 80
    and e.honoree_name <> '' and e.event_title <> ''
    and coalesce(e.design_config->>'bride','') <> '' and coalesce(e.design_config->>'groom','') <> ''
    and exists (
      select 1 from public.wedding_publication_orders p
      where p.event_id = target and p.user_id = actor and p.guided_review and p.status = 'paid'
    );
  return found;
end $$;
revoke all on function public.publish_guided_wedding(uuid,uuid,timestamptz,text) from public, anon, authenticated;
grant execute on function public.publish_guided_wedding(uuid,uuid,timestamptz,text) to service_role;
