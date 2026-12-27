-- Video tokens: hosts prepay (Cashfree) for videos rendered on Shotstack.
--
-- Each event still has its included videos (events.slideshow_video_generation_limit,
-- video_editor_generation_limit, guest_reel_render_limit). Once they're used,
-- a render costs tokens from the wallet of the person who starts it.
--
-- Every render, free or paid, is one video_charges row, written by
-- start_video_charge() before anything is sent to Shotstack. A trigger gives
-- it back when the video fails, whichever code marks it failed.
-- Balance = paid orders - charges with status 'charged'.

-- Accounts are referenced through auth.users, not admins: removing someone's
-- dashboard access deletes their admins row and can be undone, so what they
-- paid for must survive it. Deleting the account itself removes the wallet.
create table public.video_token_wallets (
  admin_id uuid primary key references auth.users (id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table public.video_token_orders (
  id uuid primary key default gen_random_uuid(),
  -- Kept for the accounts after the account is deleted.
  admin_id uuid references auth.users (id) on delete set null,
  tokens integer not null check (tokens > 0),
  amount_paise integer not null check (amount_paise >= 100),
  currency text not null default 'INR',
  environment text not null check (environment in ('sandbox', 'production')),
  -- review: paid, but the account is gone, so nobody could be given the tokens.
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired', 'review')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index video_token_orders_admin_idx on public.video_token_orders (admin_id, created_at desc);

create table public.video_charges (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('slideshow', 'video_edit', 'guest_reel')),
  -- The job id; for guest reels "<reel id>:<render_count>", since a reel is re-rendered in place.
  ref text not null,
  event_id uuid references public.events (id) on delete set null,
  admin_id uuid references auth.users (id) on delete set null,
  seconds numeric,
  -- 0 = one of the event's included videos.
  tokens integer not null default 0 check (tokens >= 0),
  status text not null default 'charged' check (status in ('charged', 'refunded')),
  refund_reason text,
  created_at timestamptz not null default now(),
  refunded_at timestamptz,
  unique (kind, ref)
);
create index video_charges_event_idx on public.video_charges (event_id, kind);
create index video_charges_admin_idx on public.video_charges (admin_id, created_at desc);

alter table public.video_token_wallets enable row level security;
alter table public.video_token_orders enable row level security;
alter table public.video_charges enable row level security;
revoke all on public.video_token_wallets, public.video_token_orders, public.video_charges from anon, authenticated;
grant all on public.video_token_wallets, public.video_token_orders, public.video_charges to service_role;

-- Videos made before tokens keep counting towards each event's included ones.
insert into public.video_charges (kind, ref, event_id, admin_id, created_at)
  select 'slideshow', 'before:' || id, event_id, admin_id, created_at from public.slideshow_video_generations;
insert into public.video_charges (kind, ref, event_id, admin_id, created_at)
  select 'video_edit', 'before:' || id, event_id, admin_id, created_at from public.video_edit_generations;
insert into public.video_charges (kind, ref, event_id, created_at)
  select 'guest_reel', 'before:' || r.id || ':' || n, r.event_id, r.created_at
  from public.guest_reels r cross join generate_series(1, r.render_count) n;

-- 1 token per 30 seconds; up to 5 seconds over is free. Same rule as lib/video-tokens.ts.
create function public.video_tokens_for(seconds numeric)
returns integer language sql immutable set search_path = ''
as $$ select greatest(1, ceil((seconds - 5) / 30))::integer $$;

-- Takes one included video, or tokens, for a render that is about to be sent.
-- Returns { status: free | paid | insufficient | unknown_length | duplicate, tokens, balance }.
-- Only free and paid may go ahead. "duplicate" stops two clicks rendering (and paying) twice.
create function public.start_video_charge(p_kind text, p_ref text, p_event uuid, p_admin uuid, p_seconds numeric)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  existing public.video_charges;
  is_owner boolean;
  allowed integer;
  used integer;
  cost integer;
  bal integer;
begin
  -- One charge at a time per event and kind, so two renders can't both take the last included video.
  perform pg_advisory_xact_lock(hashtextextended(p_event::text || p_kind, 0));

  select * into existing from public.video_charges where kind = p_kind and ref = p_ref;
  if existing.status = 'charged' then
    return jsonb_build_object('status', 'duplicate', 'tokens', existing.tokens);
  end if;

  select role = 'owner' into is_owner from public.admins where id = p_admin;
  if is_owner is null then raise exception 'Unknown account'; end if;
  select case p_kind
      when 'slideshow' then slideshow_video_generation_limit
      when 'video_edit' then video_editor_generation_limit
      when 'guest_reel' then guest_reel_render_limit end
    into allowed from public.events where id = p_event;
  if allowed is null then raise exception 'Unknown event or video kind'; end if;
  select count(*) into used from public.video_charges
    where event_id = p_event and kind = p_kind and tokens = 0 and status = 'charged';

  if is_owner or used < allowed then
    cost := 0;
  elsif p_seconds is null or p_seconds <= 0 then
    return jsonb_build_object('status', 'unknown_length', 'tokens', 0);
  else
    cost := public.video_tokens_for(p_seconds);
    update public.video_token_wallets set balance = balance - cost, updated_at = now()
      where admin_id = p_admin and balance >= cost returning balance into bal;
    if not found then
      select balance into bal from public.video_token_wallets where admin_id = p_admin;
      return jsonb_build_object('status', 'insufficient', 'tokens', cost, 'balance', coalesce(bal, 0));
    end if;
  end if;

  insert into public.video_charges (kind, ref, event_id, admin_id, seconds, tokens)
    values (p_kind, p_ref, p_event, p_admin, p_seconds, cost)
    on conflict (kind, ref) do update
      set admin_id = excluded.admin_id, seconds = excluded.seconds, tokens = excluded.tokens,
          status = 'charged', refund_reason = null, refunded_at = null, created_at = now();
  return jsonb_build_object('status', case when cost = 0 then 'free' else 'paid' end, 'tokens', cost, 'balance', bal);
end $$;

-- Lets a slideshow made before sign-up go to the renderer, at most 3 per draft
-- event (DRAFT_SLIDESHOW_LIMIT in features/start/actions/slideshow.ts). It turns
-- the job to 'rendering' itself, so jobs created in advance and sent all at once
-- can't pass the limit; a job that turns to 'error' frees its place.
create function public.claim_draft_slideshow(p_job uuid)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare draft uuid;
begin
  select j.event_id into draft from public.slideshow_video_jobs j join public.events e on e.id = j.event_id
    where j.id = p_job and j.admin_id is null and e.status = 'draft';
  if draft is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(draft::text || 'slideshow', 0));
  if (select count(*) from public.slideshow_video_jobs where event_id = draft and status in ('rendering', 'done')) >= 3 then
    return false;
  end if;
  update public.slideshow_video_jobs set status = 'rendering', updated_at = now() where id = p_job and status = 'queued';
  return found;
end $$;

-- Gives a charge back, once.
create function public.refund_video_charge(p_kind text, p_ref text, p_reason text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare charge public.video_charges;
begin
  update public.video_charges set status = 'refunded', refunded_at = now(), refund_reason = left(p_reason, 500)
    where kind = p_kind and ref = p_ref and status = 'charged' returning * into charge;
  if not found then return false; end if;
  if charge.tokens > 0 then
    update public.video_token_wallets set balance = balance + charge.tokens, updated_at = now()
      where admin_id = charge.admin_id;
  end if;
  return true;
end $$;

-- A job turning into 'error' refunds it. Not from 'done': that video was delivered.
create function public.refund_failed_video()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  perform public.refund_video_charge(tg_argv[0],
    new.id::text || case when tg_argv[0] = 'guest_reel' then ':' || (to_jsonb(new) ->> 'render_count') else '' end,
    new.error_message);
  return null;
end $$;
create trigger slideshow_video_jobs_refund after update of status on public.slideshow_video_jobs
  for each row when (new.status = 'error' and old.status not in ('error', 'done')) execute function public.refund_failed_video('slideshow');
create trigger video_edit_jobs_refund after update of status on public.video_edit_jobs
  for each row when (new.status = 'error' and old.status not in ('error', 'done')) execute function public.refund_failed_video('video_edit');
create trigger guest_reels_refund after update of status on public.guest_reels
  for each row when (new.status = 'error' and old.status not in ('error', 'done')) execute function public.refund_failed_video('guest_reel');

-- Renders nobody will finish: charged but never sent (15 minutes), or sent and
-- not collected within Shotstack's 24-hour download window. Run when a host
-- opens a video page.
create function public.release_stuck_videos(p_event uuid)
returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  update public.slideshow_video_jobs j
    set status = 'error', error_message = 'This video didn''t finish, so nothing was used.', updated_at = now()
    where j.event_id = p_event and (
      (j.status = 'rendering' and j.updated_at < now() - interval '24 hours')
      or (j.status = 'rendering' and j.shotstack_render_id is null and j.updated_at < now() - interval '15 minutes')
      or (j.status = 'queued' and exists (select 1 from public.video_charges c
        where c.kind = 'slideshow' and c.ref = j.id::text and c.status = 'charged' and c.created_at < now() - interval '15 minutes')));
  update public.guest_reels r
    set status = 'error', error_message = 'This reel didn''t finish, so nothing was used.', updated_at = now()
    where r.event_id = p_event and (
      (r.status = 'rendering' and r.updated_at < now() - interval '24 hours')
      or (r.status = 'queued' and r.updated_at < now() - interval '15 minutes'));
  update public.video_edit_jobs j
    set status = 'error', error_message = 'This video didn''t finish, so nothing was used.', updated_at = now()
    where j.event_id = p_event and j.status = 'rendering' and j.updated_at < now() - interval '24 hours';
  -- An unsent edit stays a draft so the host can press Render again.
  perform public.refund_video_charge(c.kind, c.ref, 'Never sent to the renderer')
    from public.video_charges c join public.video_edit_jobs j on c.ref = j.id::text
    where c.kind = 'video_edit' and c.status = 'charged' and c.created_at < now() - interval '15 minutes'
      and j.event_id = p_event and j.status = 'draft';
end $$;

-- Adds the tokens for a payment the server has verified with Cashfree, once.
create function public.confirm_video_token_order(target uuid)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare purchase public.video_token_orders;
begin
  select * into purchase from public.video_token_orders where id = target for update;
  if not found then return null; end if;
  if purchase.status in ('paid', 'review') then return purchase.status; end if;
  if purchase.admin_id is null then
    update public.video_token_orders set status = 'review', paid_at = now() where id = target;
    return 'review';
  end if;
  insert into public.video_token_wallets (admin_id, balance) values (purchase.admin_id, purchase.tokens)
    on conflict (admin_id) do update set balance = public.video_token_wallets.balance + excluded.balance, updated_at = now();
  update public.video_token_orders set status = 'paid', paid_at = now() where id = target;
  return 'paid';
end $$;

revoke all on function public.start_video_charge(text, text, uuid, uuid, numeric), public.refund_video_charge(text, text, text),
  public.release_stuck_videos(uuid), public.confirm_video_token_order(uuid), public.claim_draft_slideshow(uuid) from public, anon, authenticated;
grant execute on function public.start_video_charge(text, text, uuid, uuid, numeric), public.refund_video_charge(text, text, text),
  public.release_stuck_videos(uuid), public.confirm_video_token_order(uuid), public.claim_draft_slideshow(uuid) to service_role;
