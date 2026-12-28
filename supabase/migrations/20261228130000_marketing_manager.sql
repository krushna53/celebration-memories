-- EveryMoment AI Marketing Manager (/admin/marketing, owner-only, platform-level).
--
-- Who does what:
--   product-discovery Edge Function  scans the public site every Monday (pg_cron, below).
--   Claude cloud task                drafts posts and talks to Buffer through the owner's existing
--                                    Buffer connector. It reaches this database only through
--                                    /api/marketing-mcp, which has no approve action.
--   Owner                            approves at /admin/marketing.
--
-- Cloud tasks run without permission prompts, so the two approval gates are enforced here:
--   Gate 1 (production)  paid usage can't be recorded without an approved estimate within budget.
--   Gate 2 (publishing)  a post can't be claimed for Buffer unless the owner approved exactly this
--                        text, media, link and time. Any edit cancels the approval.
-- See docs/marketing-manager.md. RLS on, no policies: service role / database owner only.

create table public.marketing_automation_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  monthly_budget_inr numeric(10,2) not null default 3000 check (monthly_budget_inr between 0 and 100000),
  -- Only for showing provider prices in rupees; update it when the rate moves.
  inr_per_usd numeric(8,2) not null default 90 check (inr_per_usd between 50 and 200),
  instagram_per_week smallint not null default 7 check (instagram_per_week between 0 and 14),
  linkedin_per_week smallint not null default 3 check (linkedin_per_week between 0 and 14),
  content_focus text check (length(content_focus) <= 1000),
  cron_secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  updated_at timestamptz not null default now()
);
insert into public.marketing_automation_settings default values;

create table public.everymoment_product_discoveries (
  id uuid primary key default gen_random_uuid(),
  discovery_type text not null check (discovery_type in ('page','feature')),
  -- Path for a page, short slug for a feature.
  discovery_key text not null check (length(discovery_key) between 1 and 300),
  page_url text,
  name text not null,
  description text not null default '',
  -- What proves it: page title, headings and prices, or commit + live page for a feature.
  evidence jsonb not null default '{}',
  content_hash text not null,
  change_status text not null default 'new' check (change_status in ('baseline','new','updated','unchanged','removed')),
  deployment_status text not null default 'unverified' check (deployment_status in ('verified_live','unverified','removed')),
  marketing_priority smallint not null default 50 check (marketing_priority between 0 and 100),
  content_status text not null default 'none' check (content_status in ('none','drafted','promoted','ignored')),
  misses smallint not null default 0,
  first_discovered_at timestamptz not null default now(),
  last_modified_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_promoted_at timestamptz,
  unique (discovery_type, discovery_key)
);
create index everymoment_product_discoveries_change on public.everymoment_product_discoveries (change_status, marketing_priority desc);

create table public.marketing_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  report_type text not null check (report_type in ('discovery','performance','seo')),
  summary text not null default '',
  data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (week_start, report_type)
);

create table public.reels_campaigns (
  id uuid primary key default gen_random_uuid(),
  week_start date not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

-- One row per post on one channel. Idea, script and storyboard live with it.
create table public.reels_publishing_calendar (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.reels_campaigns(id) on delete cascade,
  discovery_id uuid references public.everymoment_product_discoveries(id) on delete set null,
  channel text not null check (channel in ('instagram','linkedin')),
  format text not null check (format in ('reel','carousel','image','text','document','video')),
  title text not null check (length(title) between 3 and 200),
  angle text not null check (length(angle) between 3 and 200),
  language text not null default 'English' check (language in ('English','Hindi','Marathi','Hinglish')),
  hook text not null default '',
  script jsonb not null default '[]',
  storyboard jsonb not null default '[]',
  caption text not null check (length(caption) between 20 and 3000),
  hashtags text[] not null default '{}',
  -- [{type, asset_id, url, alt}]: media already uploaded to Buffer (uploading publishes nothing).
  media jsonb not null default '[]' check (jsonb_typeof(media) = 'array'),
  destination_url text not null check (destination_url ~ '^https://everymoment\.in(/|\?|$)'),
  -- Every product claim with the live page that supports it.
  claims jsonb not null check (jsonb_typeof(claims) = 'array' and jsonb_array_length(claims) > 0),
  scheduled_at timestamptz not null,
  requires_paid_production boolean not null default false,
  -- idea: needs media (and gate 1 when paid) · ready: waiting for gate 2
  status text not null default 'idea' check (status in ('idea','production_approved','ready','approved','scheduled','published','failed','rejected')),
  rejection_note text,
  claimed_at timestamptz,
  attempts smallint not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (caption !~* 'krushna' and title !~* 'krushna'),
  check (channel <> 'instagram' or format in ('reel','carousel','image')),
  check (channel <> 'linkedin' or format in ('text','document','image','video')),
  check (channel <> 'instagram' or cardinality(hashtags) <= 30)
);
create index reels_publishing_calendar_status on public.reels_publishing_calendar (status, scheduled_at);
create index reels_publishing_calendar_campaign on public.reels_publishing_calendar (campaign_id);
-- No copy-pasted captions, and one post per angle per discovery per channel.
create unique index reels_publishing_calendar_caption on public.reels_publishing_calendar (md5(lower(caption))) where status <> 'rejected';
create unique index reels_publishing_calendar_angle on public.reels_publishing_calendar (discovery_id, channel, lower(angle)) where status <> 'rejected' and discovery_id is not null;

create table public.reels_cost_estimates (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.reels_publishing_calendar(id) on delete cascade,
  provider text not null,
  item text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit text not null,
  unit_cost_usd numeric(12,5) not null check (unit_cost_usd >= 0),
  price_source text not null check (price_source ~ '^https://'),
  created_at timestamptz not null default now()
);
create index reels_cost_estimates_post on public.reels_cost_estimates (post_id);

create table public.reels_approvals (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.reels_publishing_calendar(id) on delete cascade,
  gate text not null check (gate in ('production','publishing')),
  -- What was approved. If the post no longer matches, the approval no longer counts.
  fingerprint text not null,
  approved_amount_inr numeric(10,2) not null default 0,
  approved_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index reels_approvals_post on public.reels_approvals (post_id, gate, created_at desc);

-- Real spend, one row per provider call.
create table public.reels_provider_usage (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.reels_publishing_calendar(id) on delete restrict,
  provider text not null,
  external_id text,
  cost_inr numeric(10,2) not null check (cost_inr >= 0),
  created_at timestamptz not null default now()
);
create index reels_provider_usage_created on public.reels_provider_usage (created_at);

create table public.reels_buffer_posts (
  post_id uuid primary key references public.reels_publishing_calendar(id) on delete cascade,
  buffer_post_id text not null unique,
  buffer_channel_id text not null,
  external_url text,
  created_at timestamptz not null default now()
);

create table public.reels_analytics (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.reels_publishing_calendar(id) on delete cascade,
  captured_on date not null default (now() at time zone 'Asia/Kolkata')::date,
  -- Only what Buffer reports: views, reach, reactions, comments, shares, saves…
  metrics jsonb not null,
  unique (post_id, captured_on)
);

alter table public.marketing_automation_settings enable row level security;
alter table public.everymoment_product_discoveries enable row level security;
alter table public.marketing_weekly_reports enable row level security;
alter table public.reels_campaigns enable row level security;
alter table public.reels_publishing_calendar enable row level security;
alter table public.reels_cost_estimates enable row level security;
alter table public.reels_approvals enable row level security;
alter table public.reels_provider_usage enable row level security;
alter table public.reels_buffer_posts enable row level security;
alter table public.reels_analytics enable row level security;

-- ---------------------------------------------------------------- helpers

create function public.marketing_week_start(at timestamptz default now()) returns date
language sql stable set search_path = '' as $$
  select date_trunc('week', at at time zone 'Asia/Kolkata')::date
$$;

-- What gate 2 approves.
create function public.marketing_fingerprint(p public.reels_publishing_calendar) returns text
language sql immutable set search_path = '' as $$
  select md5(jsonb_build_array(p.channel, p.format, p.title, p.caption, to_jsonb(p.hashtags), p.media, p.destination_url,
    extract(epoch from p.scheduled_at))::text)
$$;

create function public.marketing_estimate_inr(target uuid) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(round(sum(e.quantity * e.unit_cost_usd) * (select inr_per_usd from public.marketing_automation_settings), 2), 0)
  from public.reels_cost_estimates e where e.post_id = target
$$;

-- What gate 1 approves: the script, the storyboard and every estimated line.
create function public.marketing_production_fingerprint(p public.reels_publishing_calendar) returns text
language sql stable set search_path = '' as $$
  select md5(p.script::text || p.storyboard::text || coalesce((
    select string_agg(concat_ws('|', e.provider, e.item, e.quantity, e.unit, e.unit_cost_usd), ';' order by e.id)
    from public.reels_cost_estimates e where e.post_id = p.id), ''))
$$;

-- This month's money: approved for posts still in production (or already spent, if higher).
create function public.marketing_month_committed_inr() returns numeric
language sql stable set search_path = '' as $$
  with month as (select date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as starts),
  approved as (
    select distinct on (a.post_id) a.post_id, a.approved_amount_inr as inr
    from public.reels_approvals a, month where a.gate = 'production' and a.created_at >= month.starts
    order by a.post_id, a.created_at desc),
  spent as (
    select u.post_id, sum(u.cost_inr) as inr from public.reels_provider_usage u, month
    where u.created_at >= month.starts group by u.post_id)
  select coalesce(sum(case when p.status = 'rejected' then coalesce(s.inr, 0) else greatest(coalesce(a.inr, 0), coalesce(s.inr, 0)) end), 0)
  from approved a full join spent s using (post_id)
  join public.reels_publishing_calendar p on p.id = post_id
$$;

-- ---------------------------------------------------------------- guards

create function public.marketing_guard_post() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if new.status not in ('idea','ready') then raise exception 'A new post starts as an idea or ready for approval.'; end if;
  elsif public.marketing_fingerprint(new) is distinct from public.marketing_fingerprint(old) then
    if old.status in ('scheduled','published') then raise exception 'This post is already in Buffer. Change it there.'; end if;
    if old.claimed_at is not null and old.status = 'approved' then raise exception 'This post is being sent to Buffer.'; end if;
    -- An edit cancels the publishing approval.
    if old.status = 'approved' then new.status := 'ready'; end if;
  end if;
  if new.channel = 'instagram' and length(new.caption) + length(array_to_string(new.hashtags, ' ')) > 2190 then
    raise exception 'Instagram allows 2,200 characters including hashtags.';
  end if;
  if new.status in ('ready','approved') and new.format <> 'text' and jsonb_array_length(new.media) = 0 then
    raise exception 'Add the final media before asking for publishing approval.';
  end if;
  if new.status in ('approved','scheduled') and not exists (
    select 1 from public.reels_approvals a where a.post_id = new.id and a.gate = 'publishing' and a.fingerprint = public.marketing_fingerprint(new)
  ) then
    raise exception 'This exact post has no publishing approval.';
  end if;
  return new;
end $$;
create trigger marketing_guard_post before insert or update on public.reels_publishing_calendar
  for each row execute function public.marketing_guard_post();

create function public.marketing_guard_buffer() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.reels_publishing_calendar where id = new.post_id and status = 'approved' and claimed_at is not null) then
    raise exception 'Only an approved, claimed post can be recorded as scheduled.';
  end if;
  return new;
end $$;
create trigger marketing_guard_buffer before insert on public.reels_buffer_posts
  for each row execute function public.marketing_guard_buffer();

create function public.marketing_guard_spend() returns trigger
language plpgsql set search_path = '' as $$
declare approval public.reels_approvals; post public.reels_publishing_calendar; spent numeric;
begin
  select * into post from public.reels_publishing_calendar where id = new.post_id for update;
  select * into approval from public.reels_approvals where post_id = new.post_id and gate = 'production' order by created_at desc limit 1;
  if approval.id is null or approval.fingerprint <> public.marketing_production_fingerprint(post) then
    raise exception 'No production approval for this script and estimate.';
  end if;
  select coalesce(sum(cost_inr), 0) into spent from public.reels_provider_usage where post_id = new.post_id;
  if spent + new.cost_inr > approval.approved_amount_inr then
    raise exception 'This would exceed the approved ₹%.', approval.approved_amount_inr;
  end if;
  return new;
end $$;
create trigger marketing_guard_spend before insert on public.reels_provider_usage
  for each row execute function public.marketing_guard_spend();

-- ---------------------------------------------------------------- owner actions (Next.js server, after requireOwner)

create function public.marketing_approve_publishing(target uuid, admin_id uuid, expected text) returns void
language plpgsql set search_path = '' as $$
declare post public.reels_publishing_calendar;
begin
  select * into post from public.reels_publishing_calendar where id = target for update;
  if post.id is null or post.status <> 'ready' then raise exception 'This post is not waiting for publishing approval.'; end if;
  if public.marketing_fingerprint(post) <> expected then raise exception 'This post changed since you opened it. Reload and check it again.'; end if;
  if post.scheduled_at < now() + interval '15 minutes' then raise exception 'Its posting time has passed. Choose a new time first.'; end if;
  insert into public.reels_approvals (post_id, gate, fingerprint, approved_by) values (target, 'publishing', expected, admin_id);
  update public.reels_publishing_calendar set status = 'approved', claimed_at = null, attempts = 0, last_error = null where id = target;
end $$;

create function public.marketing_approve_production(target uuid, admin_id uuid, expected text) returns void
language plpgsql set search_path = '' as $$
declare post public.reels_publishing_calendar; amount numeric; budget numeric;
begin
  -- Locks the settings row so two approvals can't both squeeze under the budget.
  select monthly_budget_inr into budget from public.marketing_automation_settings for update;
  select * into post from public.reels_publishing_calendar where id = target for update;
  if post.id is null or post.status <> 'idea' or not post.requires_paid_production then raise exception 'This post is not waiting for production approval.'; end if;
  if public.marketing_production_fingerprint(post) <> expected then raise exception 'The script or cost changed since you opened it. Reload and check it again.'; end if;
  amount := public.marketing_estimate_inr(target);
  if amount <= 0 then raise exception 'There is no cost estimate to approve.'; end if;
  if public.marketing_month_committed_inr() + amount > budget then raise exception 'This would go over the monthly budget of ₹%.', budget; end if;
  insert into public.reels_approvals (post_id, gate, fingerprint, approved_amount_inr, approved_by) values (target, 'production', expected, amount, admin_id);
  update public.reels_publishing_calendar set status = 'production_approved' where id = target;
end $$;

-- The owner fixing a post. Any change needs a fresh approval (see marketing_guard_post).
create function public.marketing_edit_post(target uuid, new_caption text, new_hashtags text[], new_time timestamptz) returns void
language plpgsql set search_path = '' as $$
begin
  if new_time < now() then raise exception 'Choose a time in the future.'; end if;
  update public.reels_publishing_calendar set caption = new_caption, hashtags = new_hashtags, scheduled_at = new_time,
    status = case when status = 'failed' then 'ready' else status end
  where id = target and status in ('idea','production_approved','ready','approved','failed');
  if not found then raise exception 'This post can no longer be edited here. If it is in Buffer, change it there.'; end if;
end $$;

-- Everything /admin/marketing shows.
create function public.marketing_dashboard() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'cron_secret' - 'id' from public.marketing_automation_settings s),
    'committed_inr', public.marketing_month_committed_inr(),
    'spent_inr', (select coalesce(sum(cost_inr), 0) from public.reels_provider_usage
      where created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'posts', (select coalesce(jsonb_agg(t order by t.scheduled_at), '[]') from (
      select p.id, p.channel, p.format, p.title, p.angle, p.language, p.hook, p.script, p.storyboard, p.caption, p.hashtags, p.media,
        p.destination_url, p.claims, p.scheduled_at, p.requires_paid_production, p.status, p.rejection_note, p.last_error,
        public.marketing_fingerprint(p) as fingerprint, public.marketing_production_fingerprint(p) as production_fingerprint,
        public.marketing_estimate_inr(p.id) as estimate_inr, d.name as discovery_name, b.buffer_post_id, b.external_url,
        (select coalesce(jsonb_agg(jsonb_build_object('provider', e.provider, 'item', e.item, 'quantity', e.quantity, 'unit', e.unit,
          'unit_cost_usd', e.unit_cost_usd, 'price_source', e.price_source)), '[]') from public.reels_cost_estimates e where e.post_id = p.id) as costs,
        (select a.metrics from public.reels_analytics a where a.post_id = p.id order by a.captured_on desc limit 1) as metrics
      from public.reels_publishing_calendar p
      left join public.everymoment_product_discoveries d on d.id = p.discovery_id
      left join public.reels_buffer_posts b on b.post_id = p.id
      where p.scheduled_at > now() - interval '45 days' or p.status in ('idea','production_approved','ready','approved','failed')
      order by p.scheduled_at desc limit 150) t),
    'discoveries', (select coalesce(jsonb_agg(t), '[]') from (
      select id, discovery_type, name, page_url, description, change_status, deployment_status, content_status, marketing_priority, last_modified_at, last_promoted_at
      from public.everymoment_product_discoveries order by change_status in ('new','updated','removed') desc, marketing_priority desc, name limit 200) t),
    'reports', (select coalesce(jsonb_agg(t), '[]') from (
      select week_start, report_type, summary, data, updated_at from public.marketing_weekly_reports order by week_start desc, report_type limit 24) t))
$$;

create function public.marketing_reject_post(target uuid, note text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.reels_publishing_calendar set status = 'rejected', rejection_note = nullif(trim(note), '')
  where id = target and status in ('idea','production_approved','ready','approved','failed') and (claimed_at is null or status = 'failed');
  if not found then raise exception 'This post can no longer be rejected here. If it is in Buffer, delete it there.'; end if;
end $$;

-- ---------------------------------------------------------------- weekly scan (Edge Function)

-- pages: [{key, url, status, hash, name, description, priority, evidence}]. status is the HTTP status (0 = no answer).
create function public.marketing_record_scan(pages jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare first_run boolean; known int; answered int; result jsonb;
begin
  select count(*) into known from public.everymoment_product_discoveries where discovery_type = 'page' and change_status <> 'removed';
  first_run := not exists (select 1 from public.everymoment_product_discoveries where discovery_type = 'page');
  select count(*) into answered from jsonb_array_elements(pages) x where (x->>'status')::int = 200;
  -- A site outage must not look like every page being removed.
  if answered = 0 or answered < known / 2 then raise exception 'Only % of % known pages answered. Scan ignored.', answered, known; end if;

  update public.everymoment_product_discoveries set change_status = 'unchanged'
  where discovery_type = 'page' and change_status in ('new','updated','baseline');

  insert into public.everymoment_product_discoveries as d
    (discovery_type, discovery_key, page_url, name, description, evidence, content_hash, change_status, deployment_status, marketing_priority)
  select 'page', x->>'key', x->>'url', x->>'name', coalesce(x->>'description', ''), x->'evidence', x->>'hash',
    case when first_run then 'baseline' else 'new' end, 'verified_live', (x->>'priority')::smallint
  from jsonb_array_elements(pages) x where (x->>'status')::int = 200
  on conflict (discovery_type, discovery_key) do update set
    page_url = excluded.page_url, name = excluded.name, description = excluded.description, evidence = excluded.evidence,
    marketing_priority = excluded.marketing_priority, deployment_status = 'verified_live', misses = 0, last_seen_at = now(),
    change_status = case when d.change_status = 'removed' then 'new' when d.content_hash <> excluded.content_hash then 'updated' else 'unchanged' end,
    last_modified_at = case when d.content_hash <> excluded.content_hash then now() else d.last_modified_at end,
    -- A changed page may be promoted again.
    content_status = case when d.content_hash <> excluded.content_hash and d.content_status = 'promoted' then 'none' else d.content_status end,
    content_hash = excluded.content_hash;

  -- Gone from the sitemap or 404: removed on the second scan in a row. Errors and timeouts don't count.
  update public.everymoment_product_discoveries d set
    misses = d.misses + 1,
    change_status = case when d.misses >= 1 then 'removed' else d.change_status end,
    deployment_status = case when d.misses >= 1 then 'removed' else 'unverified' end
  where d.discovery_type = 'page' and d.change_status <> 'removed'
    and not exists (select 1 from jsonb_array_elements(pages) x where x->>'key' = d.discovery_key and (x->>'status')::int not in (404, 410));

  select jsonb_build_object(
    'pages', answered, 'baseline', first_run,
    'errors', (select coalesce(jsonb_agg(x->>'url'), '[]') from jsonb_array_elements(pages) x where (x->>'status')::int not in (200, 404, 410)),
    'new', (select coalesce(jsonb_agg(discovery_key order by marketing_priority desc), '[]') from public.everymoment_product_discoveries where discovery_type = 'page' and change_status = 'new'),
    'updated', (select coalesce(jsonb_agg(discovery_key order by marketing_priority desc), '[]') from public.everymoment_product_discoveries where discovery_type = 'page' and change_status = 'updated'),
    'removed', (select coalesce(jsonb_agg(discovery_key), '[]') from public.everymoment_product_discoveries where discovery_type = 'page' and change_status = 'removed' and misses = 2 and last_seen_at > now() - interval '15 days')
  ) into result;

  insert into public.marketing_weekly_reports (week_start, report_type, summary, data)
  values (public.marketing_week_start(), 'discovery', format('%s pages checked: %s new, %s updated, %s removed.', answered,
    jsonb_array_length(result->'new'), jsonb_array_length(result->'updated'), jsonb_array_length(result->'removed')), result)
  on conflict (week_start, report_type) do update set summary = excluded.summary, data = excluded.data, updated_at = now();
  return result;
end $$;

-- ---------------------------------------------------------------- cloud task (Buffer + drafting)

-- Everything the weekly run needs to know, in one read.
create function public.marketing_agent_brief() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'settings', (select to_jsonb(s) - 'cron_secret' - 'id' from public.marketing_automation_settings s),
    'week_start', public.marketing_week_start(),
    'budget_left_inr', (select monthly_budget_inr - public.marketing_month_committed_inr() from public.marketing_automation_settings),
    'discovery_report', (select data from public.marketing_weekly_reports where report_type = 'discovery' order by week_start desc limit 1),
    'to_promote', (select coalesce(jsonb_agg(t), '[]') from (
      select id, discovery_type, discovery_key, page_url, name, description, evidence, change_status, marketing_priority, last_promoted_at
      from public.everymoment_product_discoveries
      where deployment_status = 'verified_live' and content_status = 'none' and marketing_priority > 0
      order by change_status in ('new','updated') desc, marketing_priority desc limit 25) t),
    'known_features', (select coalesce(jsonb_agg(discovery_key), '[]') from public.everymoment_product_discoveries where discovery_type = 'feature'),
    'recent_posts', (select coalesce(jsonb_agg(t), '[]') from (
      select p.id, p.channel, p.format, p.title, p.angle, p.hook, p.status, p.rejection_note, p.scheduled_at, b.buffer_post_id,
        (select a.metrics from public.reels_analytics a where a.post_id = p.id order by a.captured_on desc limit 1) as metrics
      from public.reels_publishing_calendar p left join public.reels_buffer_posts b on b.post_id = p.id
      where p.created_at > now() - interval '45 days' order by p.scheduled_at desc limit 60) t))
$$;

create function public.marketing_record_feature(item jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare saved uuid; live boolean;
begin
  if coalesce(item->>'key', '') = '' or coalesce(item->>'name', '') = '' then raise exception 'A feature needs a key and a name.'; end if;
  -- Code alone proves nothing: it is live only if a page the scan reached today or this week shows it.
  live := coalesce(item->'evidence'->>'live_quote', '') <> '' and exists (
    select 1 from public.everymoment_product_discoveries
    where discovery_type = 'page' and page_url = item->>'page_url' and deployment_status = 'verified_live' and last_seen_at > now() - interval '8 days');
  insert into public.everymoment_product_discoveries as d
    (discovery_type, discovery_key, page_url, name, description, evidence, content_hash, deployment_status, marketing_priority)
  values ('feature', item->>'key', item->>'page_url', item->>'name', coalesce(item->>'description', ''), coalesce(item->'evidence', '{}'),
    md5(concat(item->>'name', item->>'description')), case when live then 'verified_live' else 'unverified' end,
    least(100, greatest(0, coalesce((item->>'priority')::int, 60))))
  on conflict (discovery_type, discovery_key) do update set
    page_url = excluded.page_url, name = excluded.name, description = excluded.description, evidence = excluded.evidence,
    deployment_status = excluded.deployment_status, last_seen_at = now(),
    change_status = case when d.content_hash <> excluded.content_hash then 'updated' else 'unchanged' end,
    last_modified_at = case when d.content_hash <> excluded.content_hash then now() else d.last_modified_at end,
    content_status = case when d.content_hash <> excluded.content_hash and d.content_status = 'promoted' then 'none' else d.content_status end,
    content_hash = excluded.content_hash
  returning id into saved;
  return saved;
end $$;

create function public.marketing_submit_post(item jsonb) returns uuid
language plpgsql set search_path = '' as $$
declare campaign uuid; saved uuid; source public.everymoment_product_discoveries; week date; line jsonb; costs jsonb;
begin
  costs := coalesce(item->'cost_estimates', '[]');
  if item->>'discovery_id' is not null then
    select * into source from public.everymoment_product_discoveries where id = (item->>'discovery_id')::uuid;
    if source.id is null or source.deployment_status <> 'verified_live' then raise exception 'Not verified as live, so it cannot be promoted.'; end if;
  end if;
  if (item->>'scheduled_at')::timestamptz < now() then raise exception 'The posting time is in the past.'; end if;
  week := public.marketing_week_start((item->>'scheduled_at')::timestamptz);
  insert into public.reels_campaigns (week_start, name) values (week, 'Week of ' || to_char(week, 'DD Mon YYYY'))
  on conflict (week_start) do update set name = excluded.name returning id into campaign;
  insert into public.reels_publishing_calendar
    (campaign_id, discovery_id, channel, format, title, angle, language, hook, script, storyboard, caption, hashtags, media, destination_url, claims, scheduled_at, requires_paid_production, status)
  values (campaign, source.id, item->>'channel', item->>'format', item->>'title', item->>'angle', coalesce(item->>'language', 'English'),
    coalesce(item->>'hook', ''), coalesce(item->'script', '[]'), coalesce(item->'storyboard', '[]'), item->>'caption',
    array(select jsonb_array_elements_text(coalesce(item->'hashtags', '[]'))), coalesce(item->'media', '[]'), item->>'destination_url', item->'claims',
    (item->>'scheduled_at')::timestamptz, jsonb_array_length(costs) > 0,
    case when jsonb_array_length(costs) = 0 and (item->>'format' = 'text' or jsonb_array_length(coalesce(item->'media', '[]')) > 0) then 'ready' else 'idea' end)
  returning id into saved;
  for line in select * from jsonb_array_elements(costs) loop
    insert into public.reels_cost_estimates (post_id, provider, item, quantity, unit, unit_cost_usd, price_source)
    values (saved, line->>'provider', line->>'item', (line->>'quantity')::numeric, line->>'unit', (line->>'unit_cost_usd')::numeric, line->>'price_source');
  end loop;
  update public.everymoment_product_discoveries set content_status = 'drafted' where id = source.id;
  return saved;
end $$;

-- Final media for an idea. Paid ideas must have passed gate 1.
create function public.marketing_attach_media(target uuid, files jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  update public.reels_publishing_calendar set media = files, status = 'ready'
  where id = target and (status in ('production_approved','ready') or (status = 'idea' and not requires_paid_production));
  if not found then raise exception 'This post cannot take media now (is production approved?).'; end if;
end $$;

create function public.marketing_approved_queue() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'channel', p.channel, 'format', p.format, 'title', p.title, 'caption', p.caption,
    'hashtags', p.hashtags, 'media', p.media, 'destination_url', p.destination_url, 'scheduled_at', p.scheduled_at,
    -- Claimed earlier but never confirmed: look for it in Buffer before creating anything.
    'maybe_already_created', p.claimed_at is not null) order by p.scheduled_at), '[]')
  from public.reels_publishing_calendar p
  where p.status = 'approved' and p.attempts < 3 and (select enabled from public.marketing_automation_settings)
$$;

-- Call right before creating the Buffer post. Fails unless the owner approved exactly this content.
create function public.marketing_claim_post(target uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare post public.reels_publishing_calendar;
begin
  if not (select enabled from public.marketing_automation_settings) then raise exception 'The marketing manager is paused.'; end if;
  select * into post from public.reels_publishing_calendar where id = target for update;
  if post.id is null or post.status <> 'approved' then raise exception 'This post is not approved.'; end if;
  if post.claimed_at is not null then raise exception 'Already claimed. Look for it in Buffer first; if it is not there, call marketing_record_failure.'; end if;
  if post.attempts >= 3 then raise exception 'Three attempts failed. The owner has to look at this one.'; end if;
  if post.scheduled_at < now() then raise exception 'Its posting time has passed. The owner has to choose a new time.'; end if;
  update public.reels_publishing_calendar set claimed_at = now(), attempts = attempts + 1 where id = target;
  return to_jsonb(post);
end $$;

create function public.marketing_record_scheduled(target uuid, buffer_id text, buffer_channel text) returns void
language plpgsql set search_path = '' as $$
begin
  insert into public.reels_buffer_posts (post_id, buffer_post_id, buffer_channel_id) values (target, buffer_id, buffer_channel);
  update public.reels_publishing_calendar set status = 'scheduled', last_error = null where id = target;
end $$;

create function public.marketing_record_failure(target uuid, message text) returns void
language plpgsql set search_path = '' as $$
begin
  update public.reels_publishing_calendar set claimed_at = null, last_error = left(message, 500),
    status = case when status = 'scheduled' or attempts >= 3 then 'failed' else status end
  where id = target and status in ('approved','scheduled');
  if not found then raise exception 'Nothing to mark as failed.'; end if;
end $$;

-- After Buffer reports the post as sent; call again later to refresh the numbers.
create function public.marketing_record_published(buffer_id text, url text, numbers jsonb) returns void
language plpgsql set search_path = '' as $$
declare target uuid; source uuid;
begin
  update public.reels_buffer_posts set external_url = coalesce(url, external_url) where buffer_post_id = buffer_id returning post_id into target;
  if target is null then raise exception 'Unknown Buffer post.'; end if;
  update public.reels_publishing_calendar set status = 'published' where id = target and status in ('scheduled','published') returning discovery_id into source;
  update public.everymoment_product_discoveries set content_status = 'promoted', last_promoted_at = now() where id = source and content_status <> 'promoted';
  if numbers is not null and numbers <> '{}'::jsonb then
    insert into public.reels_analytics (post_id, metrics) values (target, numbers)
    on conflict (post_id, captured_on) do update set metrics = excluded.metrics;
  end if;
end $$;

create function public.marketing_save_report(kind text, headline text, body jsonb) returns void
language sql set search_path = '' as $$
  insert into public.marketing_weekly_reports (week_start, report_type, summary, data)
  values (public.marketing_week_start(), kind, headline, body)
  on conflict (week_start, report_type) do update set summary = excluded.summary, data = excluded.data, updated_at = now()
$$;

-- Functions are callable by everyone by default; the public API roles must not reach these.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'marketing\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- Monday 00:30 UTC = 6:00 AM IST, half an hour before the cloud task drafts the week.
-- <SUPABASE_URL> is a placeholder (see 0024_guest_reminder_cron.sql); replace it when applying.
select cron.schedule('marketing-product-discovery', '30 0 * * 1', $$
  select net.http_post(
    url := '<SUPABASE_URL>/functions/v1/product-discovery',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select cron_secret from public.marketing_automation_settings)),
    body := '{}'::jsonb,
    -- The scan takes about half a minute; pg_net gives up after 5 seconds by default.
    timeout_milliseconds := 120000)
  where (select enabled from public.marketing_automation_settings);
$$);
