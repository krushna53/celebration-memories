-- Template showcase reels (/admin/template-reels, owner-only). Needs 20261228130000_marketing_manager.sql.
--
-- Approving a wedding design saves a version of it and queues two reels: laptop and phone.
-- scripts/template-reels/worker.mjs films the real design page, renders the MP4 and puts it in review.
-- Nothing here publishes. A scheduled reel becomes a post in reels_publishing_calendar, so the Marketing
-- Manager's publishing gate and Buffer handover apply to it like to any other post.
-- A reel's video never changes: every edit is a new take, and takes stay with the design version they show.
-- See docs/template-reels.md. RLS on, no policies: service role only.

create table public.template_reel_settings (
  id boolean primary key default true check (id),
  -- 'photo' films our own green-screen photos and costs nothing. Others: lib/template-reels/providers.ts.
  provider text not null default 'photo' check (provider in ('photo','runway','kling','veo','xai')),
  model text,
  quality text not null default '720p' check (quality in ('720p','1080p')),
  seconds smallint not null default 20 check (seconds between 15 and 25),
  language text not null default 'English' check (language in ('English','Hinglish')),
  voice text not null default 'none' check (voice in ('none','openai','elevenlabs')),
  voice_id text check (length(voice_id) <= 100),
  monthly_reel_limit smallint not null default 40 check (monthly_reel_limit between 0 and 500),
  monthly_budget_inr numeric(10,2) not null default 0 check (monthly_budget_inr between 0 and 100000),
  updated_at timestamptz not null default now()
);
insert into public.template_reel_settings default values;

create table public.template_reel_versions (
  id uuid primary key default gen_random_uuid(),
  template_id text not null check (template_id ~ '^[a-z0-9-]{2,80}$'),
  version int not null,
  name text not null,
  preview_path text not null check (preview_path ~ '^/[a-z0-9/_-]+$'),
  -- A copy of the design's catalogue entry and sample couple. The design itself is never written to.
  config jsonb not null,
  config_hash text not null,
  approved_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (template_id, version)
);

create table public.template_reels (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.template_reel_versions(id) on delete restrict,
  style text not null check (style in ('laptop','phone')),
  take int not null default 1,
  status text not null default 'queued' check (status in ('queued','rendering','review','approved','scheduled','rejected','failed')),
  -- Written by the worker from the sections the real page has; the owner's edits arrive as a new take's storyboard.
  storyboard jsonb,
  caption text not null default '' check (length(caption) <= 2000),
  hashtags text[] not null default '{}' check (cardinality(hashtags) <= 30),
  provider text not null default 'photo',
  seconds numeric(5,2),
  video_path text,
  cover_path text,
  -- [{id, label, layout, path}]: screenshots of the design's sections.
  shots jsonb not null default '[]',
  -- [{id, label, ok, detail, blocking}] from the worker.
  checks jsonb not null default '[]',
  qa_score smallint check (qa_score between 0 and 100),
  error text,
  attempts smallint not null default 0,
  claimed_at timestamptz,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  review_note text check (length(review_note) <= 500),
  post_id uuid references public.reels_publishing_calendar(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, style, take)
);
create index template_reels_status on public.template_reels (status, created_at);
create index template_reels_post on public.template_reels (post_id);

-- Money, recorded before each paid call so a crash can't hide it. cache_key: the same clip is never bought twice.
create table public.template_reel_spend (
  id uuid primary key default gen_random_uuid(),
  reel_id uuid not null references public.template_reels(id) on delete restrict,
  provider text not null,
  cache_key text not null,
  cost_inr numeric(10,2) not null check (cost_inr >= 0),
  external_id text,
  created_at timestamptz not null default now()
);
create index template_reel_spend_reel on public.template_reel_spend (reel_id);
create index template_reel_spend_month on public.template_reel_spend (created_at);

alter table public.template_reel_settings enable row level security;
alter table public.template_reel_versions enable row level security;
alter table public.template_reels enable row level security;
alter table public.template_reel_spend enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('template-reels', 'template-reels', false, 104857600, array['video/mp4','image/jpeg'])
on conflict (id) do nothing;

create function public.template_reels_month() returns timestamptz
language sql stable set search_path = '' as $$
  select date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
$$;

-- ---------------------------------------------------------------- guards

create function public.template_reels_guard() returns trigger
language plpgsql set search_path = '' as $$
declare made int; allowed int;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'queued' then raise exception 'A new reel starts in the queue.'; end if;
    -- The lock makes two simultaneous requests count each other.
    select monthly_reel_limit into allowed from public.template_reel_settings for update;
    select count(*) into made from public.template_reels where created_at >= public.template_reels_month();
    if made >= allowed then raise exception 'This month''s limit of % reels is reached. Raise it in the settings.', allowed; end if;
    return new;
  end if;
  new.updated_at := now();
  if old.status in ('review','approved','scheduled','rejected') and
    (new.video_path, new.storyboard, new.version_id, new.style, new.take) is distinct from (old.video_path, old.storyboard, old.version_id, old.style, old.take) then
    raise exception 'A finished reel can''t be changed. Make a new take.';
  end if;
  if new.status = 'approved' and new.status <> old.status and (old.status not in ('review','scheduled') or new.approved_by is null) then
    raise exception 'Only a reel in review can be approved, by the owner.';
  end if;
  if new.status = 'scheduled' and new.status <> old.status and (old.status <> 'approved' or new.post_id is null) then
    raise exception 'Only an approved reel can be scheduled.';
  end if;
  return new;
end $$;
create trigger template_reels_guard before insert or update on public.template_reels
  for each row execute function public.template_reels_guard();

-- Every approved version gets both reels, whoever approves it (this page today, a template factory later).
create function public.template_reels_queue_both() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.template_reels (version_id, style) values (new.id, 'laptop'), (new.id, 'phone');
  return new;
end $$;
create trigger template_reels_queue_both after insert on public.template_reel_versions
  for each row execute function public.template_reels_queue_both();

-- ---------------------------------------------------------------- owner (Next.js server, after requireOwner)

create function public.template_reels_approve_design(item jsonb, admin_id uuid, force boolean default false) returns uuid
language plpgsql set search_path = '' as $$
declare latest public.template_reel_versions; saved uuid;
begin
  perform pg_advisory_xact_lock(hashtext('template_reels:' || (item->>'template_id')));
  select * into latest from public.template_reel_versions where template_id = item->>'template_id' order by version desc limit 1;
  if latest.config_hash = item->>'config_hash' and not force then raise exception 'This version already has its reels.'; end if;
  insert into public.template_reel_versions (template_id, version, name, preview_path, config, config_hash, approved_by)
  values (item->>'template_id', coalesce(latest.version, 0) + 1, item->>'name', item->>'preview_path', item->'config', item->>'config_hash', admin_id)
  returning id into saved;
  return saved;
end $$;

-- An edit or a regenerated scene: a new take of the same design version. The old one stays.
create function public.template_reels_new_take(source uuid, new_storyboard jsonb, new_caption text, new_hashtags text[]) returns uuid
language plpgsql set search_path = '' as $$
declare old public.template_reels; saved uuid;
begin
  select * into old from public.template_reels where id = source;
  if old.id is null then raise exception 'That reel no longer exists.'; end if;
  perform pg_advisory_xact_lock(hashtext('template_reels:' || old.version_id || old.style));
  if exists (select 1 from public.template_reels where version_id = old.version_id and style = old.style and status in ('queued','rendering')) then
    raise exception 'A new take of this reel is already being made.';
  end if;
  insert into public.template_reels (version_id, style, take, storyboard, caption, hashtags)
  select old.version_id, old.style, max(take) + 1, new_storyboard, new_caption, new_hashtags
  from public.template_reels where version_id = old.version_id and style = old.style
  returning id into saved;
  return saved;
end $$;

create function public.template_reels_approve(target uuid, admin_id uuid) returns void
language plpgsql set search_path = '' as $$
declare reel public.template_reels;
begin
  select * into reel from public.template_reels where id = target for update;
  if reel.id is null or reel.status <> 'review' then raise exception 'This reel is not waiting for review.'; end if;
  if exists (select 1 from jsonb_array_elements(reel.checks) c where (c->>'blocking')::boolean and not (c->>'ok')::boolean) then
    raise exception 'A quality check failed. Make a new take first.';
  end if;
  update public.template_reels set status = 'approved', approved_by = admin_id, approved_at = now(), review_note = null where id = target;
end $$;

create function public.template_reels_reject(target uuid, note text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.template_reels set status = 'rejected', review_note = nullif(trim(note), '') where id = target and status in ('review','approved');
  if not found then raise exception 'This reel can''t be rejected now.'; end if;
end $$;

create function public.template_reels_retry(target uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update public.template_reels set status = 'queued', attempts = 0, error = null, claimed_at = null where id = target and status = 'failed';
  if not found then raise exception 'Only a failed reel can be tried again.'; end if;
end $$;

-- Turns an approved reel into an Instagram post and approves exactly that post: the owner chose its caption,
-- video and time in the same step. The Marketing Manager sends it to Buffer; any later edit there needs a new approval.
create function public.template_reels_schedule(target uuid, admin_id uuid, item jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare reel public.template_reels; post public.reels_publishing_calendar; saved uuid;
begin
  select * into reel from public.template_reels where id = target for update;
  if reel.id is null or reel.status <> 'approved' then raise exception 'Approve the reel first.'; end if;
  saved := public.marketing_submit_post(item || jsonb_build_object('channel', 'instagram', 'format', 'reel',
    'media', jsonb_build_array(jsonb_build_object('type', 'video', 'asset_id', 'template-reel:' || target))));
  select * into post from public.reels_publishing_calendar where id = saved;
  perform public.marketing_approve_publishing(saved, admin_id, public.marketing_fingerprint(post));
  update public.template_reels set status = 'scheduled', post_id = saved, caption = item->>'caption', hashtags = post.hashtags where id = target;
  return saved;
end $$;

-- Rejected in the Marketing Manager: the reel can be scheduled again.
create function public.template_reels_unschedule() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.template_reels set status = 'approved', post_id = null where post_id = new.id and status = 'scheduled';
  return new;
end $$;
create trigger template_reels_unschedule after update of status on public.reels_publishing_calendar
  for each row when (new.status = 'rejected' and old.status <> 'rejected') execute function public.template_reels_unschedule();

-- ---------------------------------------------------------------- worker

-- One job at a time per worker; a worker that died gives its job back after 45 minutes.
create function public.template_reels_claim() returns jsonb
language plpgsql set search_path = '' as $$
declare job public.template_reels;
begin
  update public.template_reels set status = 'failed', error = 'The renderer stopped three times on this reel.'
  where status = 'rendering' and claimed_at < now() - interval '45 minutes' and attempts >= 3;
  select * into job from public.template_reels
  where status = 'queued' or (status = 'rendering' and claimed_at < now() - interval '45 minutes')
  order by created_at, style for update skip locked limit 1;
  if job.id is null then return null; end if;
  update public.template_reels set status = 'rendering', claimed_at = now(), attempts = attempts + 1, error = null where id = job.id returning * into job;
  return jsonb_build_object('reel', to_jsonb(job), 'version', (select to_jsonb(v) from public.template_reel_versions v where v.id = job.version_id),
    'settings', (select to_jsonb(s) from public.template_reel_settings s),
    -- How many reels of this style came before: picks a different photo, hook and call to action each time.
    'turn', (select count(*) from public.template_reels r where r.style = job.style and r.created_at < job.created_at));
end $$;

create function public.template_reels_spend(target uuid, by_provider text, key text, amount numeric) returns uuid
language plpgsql set search_path = '' as $$
declare budget numeric; spent numeric; saved uuid;
begin
  select monthly_budget_inr into budget from public.template_reel_settings for update;
  select coalesce(sum(cost_inr), 0) into spent from public.template_reel_spend where created_at >= public.template_reels_month();
  if spent + amount > budget then raise exception 'This clip (₹%) would go over the monthly reel budget of ₹%.', amount, budget; end if;
  if not exists (select 1 from public.template_reels where id = target and status = 'rendering') then raise exception 'This reel is not being made.'; end if;
  insert into public.template_reel_spend (reel_id, provider, cache_key, cost_inr) values (target, by_provider, key, amount) returning id into saved;
  return saved;
end $$;

create function public.template_reels_rate() returns numeric
language sql stable set search_path = '' as $$ select inr_per_usd from public.marketing_automation_settings $$;

create function public.template_reels_finish(target uuid, claimed timestamptz, result jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  update public.template_reels set status = 'review', storyboard = result->'storyboard', provider = result->>'provider',
    caption = case when caption = '' then result->>'caption' else caption end,
    hashtags = case when cardinality(hashtags) = 0 then array(select jsonb_array_elements_text(result->'hashtags')) else hashtags end,
    seconds = (result->>'seconds')::numeric, video_path = result->>'video_path', cover_path = result->>'cover_path',
    shots = result->'shots', checks = result->'checks', qa_score = (result->>'qa_score')::smallint
  where id = target and status = 'rendering' and claimed_at = claimed;
  if not found then raise exception 'Another worker took over this reel.'; end if;
end $$;

create function public.template_reels_fail(target uuid, claimed timestamptz, reason text) returns void
language sql set search_path = '' as $$
  update public.template_reels set status = 'failed', error = left(reason, 500) where id = target and status = 'rendering' and claimed_at = claimed
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'template\_reel%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.name);
    execute format('grant execute on function %s to service_role', f.name);
  end loop;
end $$;
