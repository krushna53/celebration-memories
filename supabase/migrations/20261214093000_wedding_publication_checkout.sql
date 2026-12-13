create table public.wedding_publication_publishers (
  event_id uuid primary key references public.events(id),
  user_id uuid not null references auth.users(id)
);

create table public.wedding_publication_orders (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  user_id uuid not null references auth.users(id),
  event_version timestamptz not null,
  design_slug text not null,
  snapshot jsonb not null,
  customer_phone text not null,
  status text not null default 'pending' check (status in ('pending','published','review','expired')),
  created_at timestamptz not null default now()
);

create unique index wedding_publication_pending_event
  on public.wedding_publication_orders(event_id) where status = 'pending';
alter table public.wedding_publication_publishers enable row level security;
alter table public.wedding_publication_orders enable row level security;
revoke all on public.wedding_publication_publishers, public.wedding_publication_orders from public, anon, authenticated;
grant select, insert, update on public.wedding_publication_publishers, public.wedding_publication_orders to service_role;

create function public.confirm_wedding_publication(target uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  purchase public.wedding_publication_orders;
begin
  select * into purchase from public.wedding_publication_orders where id = target for update;
  if not found then return null; end if;
  if purchase.status in ('published', 'review') then return purchase.status; end if;

  perform 1 from public.wedding_publication_publishers p
  where p.event_id = purchase.event_id and p.user_id = purchase.user_id
  for update of p;

  if found then
    update public.events
    set design_config = coalesce(design_config, '{}'::jsonb) || purchase.snapshot
    where id = purchase.event_id and updated_at = purchase.event_version
      and status = 'active' and page_status = 'published' and template_slug = 'punjabi-wedding';
    if found then
      update public.wedding_publication_orders set status = 'published' where id = target;
      return 'published';
    end if;
  end if;

  update public.wedding_publication_orders set status = 'review' where id = target;
  return 'review';
end;
$$;

revoke all on function public.confirm_wedding_publication(uuid) from public, anon, authenticated;
grant execute on function public.confirm_wedding_publication(uuid) to service_role;
