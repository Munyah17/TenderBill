-- Tender Bill App — first-party analytics & lead capture
-- Run after 0020_payments.sql.
--
-- analytics_sessions / analytics_events power the Super Admin marketing
-- console (who uses the app, when, from where, what they look at).
-- lead_captures stores marketing leads collected by popups/offer forms.
--
-- Everything is backend-only: forced RLS, zero client policies, and all
-- access flows through service-role API routes. RPCs are service_role-only
-- per the repo's deny-by-default posture. IPs are never stored — only the
-- coarse country code supplied by the platform edge.

create table if not exists public.analytics_sessions (
  session_id uuid primary key,
  visitor_id uuid not null,
  user_id uuid references auth.users(id) on delete set null,
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  page_views integer not null default 0,
  events integer not null default 0,
  landing_path text not null default '' check (char_length(landing_path) <= 300),
  referrer text not null default '' check (char_length(referrer) <= 500),
  referrer_host text not null default '' check (char_length(referrer_host) <= 200),
  utm jsonb not null default '{}',
  device text not null default '' check (char_length(device) <= 40),
  browser text not null default '' check (char_length(browser) <= 60),
  os text not null default '' check (char_length(os) <= 60),
  country text not null default '' check (char_length(country) <= 8),
  is_new_visitor boolean not null default true
);

comment on table public.analytics_sessions is
  'Browser sessions for first-party analytics (marketing console). Backend service-role access only.';

create index if not exists analytics_sessions_seen_idx
  on public.analytics_sessions (last_seen desc);
create index if not exists analytics_sessions_visitor_idx
  on public.analytics_sessions (visitor_id, started_at desc);
create index if not exists analytics_sessions_user_idx
  on public.analytics_sessions (user_id, started_at desc) where user_id is not null;

alter table public.analytics_sessions enable row level security;
alter table public.analytics_sessions force row level security;
revoke all on public.analytics_sessions from public, anon, authenticated, service_role;
grant select, insert, update on public.analytics_sessions to service_role;

create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.analytics_sessions(session_id) on delete cascade,
  visitor_id uuid not null,
  user_id uuid references auth.users(id) on delete set null,
  type text not null check (char_length(type) between 1 and 40),
  path text not null default '' check (char_length(path) <= 300),
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

comment on table public.analytics_events is
  'Granular analytics events (page_view, tender_view, search, heartbeat, …). Backend service-role access only.';

create index if not exists analytics_events_created_idx
  on public.analytics_events (created_at desc);
create index if not exists analytics_events_type_idx
  on public.analytics_events (type, created_at desc);
create index if not exists analytics_events_visitor_idx
  on public.analytics_events (visitor_id, created_at desc);
create index if not exists analytics_events_user_idx
  on public.analytics_events (user_id, created_at desc) where user_id is not null;

alter table public.analytics_events enable row level security;
alter table public.analytics_events force row level security;
revoke all on public.analytics_events from public, anon, authenticated, service_role;
grant select, insert on public.analytics_events to service_role;

create table if not exists public.lead_captures (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 5 and 254),
  full_name text not null default '' check (char_length(full_name) <= 160),
  phone text not null default '' check (char_length(phone) <= 40),
  interests text[] not null default '{}' check (cardinality(interests) <= 30),
  source text not null default 'popup' check (char_length(source) <= 40),
  offer text not null default '' check (char_length(offer) <= 200),
  consent boolean not null,
  user_id uuid references auth.users(id) on delete set null,
  visitor_id uuid,
  country text not null default '' check (char_length(country) <= 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (email, source)
);

comment on table public.lead_captures is
  'Marketing leads collected via popups and offer forms. consent must be true — no consent, no record. Service-role access only.';

create index if not exists lead_captures_created_idx
  on public.lead_captures (created_at desc);

alter table public.lead_captures enable row level security;
alter table public.lead_captures force row level security;
revoke all on public.lead_captures from public, anon, authenticated, service_role;
grant select, insert, update on public.lead_captures to service_role;

-- Atomic session upsert + event insert. Called by /api/track once per hit so
-- counters stay correct without read-modify-write races.
create or replace function public.analytics_hit(
  p_session uuid,
  p_visitor uuid,
  p_user uuid,
  p_type text,
  p_path text,
  p_meta jsonb,
  p_landing text,
  p_referrer text,
  p_referrer_host text,
  p_utm jsonb,
  p_device text,
  p_browser text,
  p_os text,
  p_country text,
  p_is_new boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.analytics_sessions as s (
    session_id, visitor_id, user_id, landing_path, referrer, referrer_host,
    utm, device, browser, os, country, is_new_visitor,
    page_views, events
  ) values (
    p_session, p_visitor, p_user, p_landing, p_referrer, p_referrer_host,
    coalesce(p_utm, '{}'), p_device, p_browser, p_os, p_country, p_is_new,
    case when p_type = 'page_view' then 1 else 0 end, 1
  )
  on conflict (session_id) do update set
    last_seen = now(),
    user_id = coalesce(excluded.user_id, s.user_id),
    page_views = s.page_views + case when p_type = 'page_view' then 1 else 0 end,
    events = s.events + 1;

  insert into public.analytics_events (session_id, visitor_id, user_id, type, path, meta)
  values (p_session, p_visitor, p_user, p_type, p_path, coalesce(p_meta, '{}'));
end;
$$;

revoke execute on function public.analytics_hit(uuid, uuid, uuid, text, text, jsonb, text, text, text, jsonb, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.analytics_hit(uuid, uuid, uuid, text, text, jsonb, text, text, text, jsonb, text, text, text, text, boolean)
  to service_role;

-- One-call aggregate for the admin console. Returns a jsonb dashboard payload
-- covering traffic, engagement, devices, sources and interest signals.
create or replace function public.admin_analytics_summary(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => p_days);
  v_result jsonb;
begin
  select jsonb_build_object(
    'generated_at', now(),
    'days', p_days,

    'totals', (
      select jsonb_build_object(
        'sessions', count(*),
        'visitors', count(distinct visitor_id),
        'identified_users', count(distinct user_id) filter (where user_id is not null),
        'page_views', coalesce(sum(page_views), 0),
        'events', coalesce(sum(events), 0),
        'new_visitor_sessions', count(*) filter (where is_new_visitor),
        'avg_duration_secs', coalesce(avg(extract(epoch from (last_seen - started_at)))::int, 0),
        'avg_pages_per_session', coalesce(round(avg(page_views), 1), 0)
      )
      from public.analytics_sessions
      where started_at >= v_since
    ),

    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', day, 'sessions', sessions, 'visitors', visitors, 'users', users
      ) order by day), '[]'::jsonb)
      from (
        select started_at::date as day,
               count(*) as sessions,
               count(distinct visitor_id) as visitors,
               count(distinct user_id) filter (where user_id is not null) as users
        from public.analytics_sessions
        where started_at >= v_since
        group by 1
      ) d
    ),

    'top_pages', (
      select coalesce(jsonb_agg(jsonb_build_object('path', path, 'views', views) order by views desc), '[]'::jsonb)
      from (
        select path, count(*) as views
        from public.analytics_events
        where type = 'page_view' and created_at >= v_since
        group by path order by views desc limit 15
      ) p
    ),

    'events', (
      select coalesce(jsonb_agg(jsonb_build_object('type', type, 'count', n) order by n desc), '[]'::jsonb)
      from (
        select type, count(*) as n
        from public.analytics_events
        where created_at >= v_since
        group by type order by n desc
      ) e
    ),

    'referrers', (
      select coalesce(jsonb_agg(jsonb_build_object('host', host, 'sessions', n) order by n desc), '[]'::jsonb)
      from (
        select case when referrer_host = '' then '(direct / none)' else referrer_host end as host, count(*) as n
        from public.analytics_sessions
        where started_at >= v_since
        group by 1 order by n desc limit 15
      ) r
    ),

    'utm', (
      select coalesce(jsonb_agg(jsonb_build_object('source', source, 'medium', medium, 'campaign', campaign, 'sessions', n) order by n desc), '[]'::jsonb)
      from (
        select coalesce(utm->>'source','') as source,
               coalesce(utm->>'medium','') as medium,
               coalesce(utm->>'campaign','') as campaign,
               count(*) as n
        from public.analytics_sessions
        where started_at >= v_since and utm <> '{}'::jsonb
        group by 1,2,3 order by n desc limit 15
      ) u
    ),

    'devices', (
      select coalesce(jsonb_agg(jsonb_build_object('device', device, 'browser', browser, 'os', os, 'sessions', n) order by n desc), '[]'::jsonb)
      from (
        select device, browser, os, count(*) as n
        from public.analytics_sessions
        where started_at >= v_since
        group by device, browser, os order by n desc limit 12
      ) dv
    ),

    'countries', (
      select coalesce(jsonb_agg(jsonb_build_object('country', country, 'sessions', n) order by n desc), '[]'::jsonb)
      from (
        select case when country = '' then '(unknown)' else country end as country, count(*) as n
        from public.analytics_sessions
        where started_at >= v_since
        group by 1 order by n desc limit 15
      ) c
    ),

    -- Marketing interest signals: tender categories users actually view,
    -- plus interest tags leads picked in the popup.
    'interests', (
      select coalesce(jsonb_agg(jsonb_build_object('interest', interest, 'signals', n) order by n desc), '[]'::jsonb)
      from (
        select cat as interest, count(*) as n
        from (
          select jsonb_array_elements_text(e.meta->'categories') as cat
          from public.analytics_events e
          where e.type = 'tender_view' and e.created_at >= v_since
            and jsonb_typeof(e.meta->'categories') = 'array'
          union all
          select unnest(l.interests)
          from public.lead_captures l
          where l.created_at >= v_since
        ) all_cats
        group by cat order by n desc limit 20
      ) i
    ),

    'top_tenders', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'tender_id', tender_id, 'title', title, 'views', n
      ) order by n desc), '[]'::jsonb)
      from (
        select e.meta->>'tender_id' as tender_id,
               max(e.meta->>'title') as title,
               count(*) as n
        from public.analytics_events e
        where e.type = 'tender_view' and e.created_at >= v_since
        group by 1 order by n desc limit 10
      ) t
    ),

    'lead_count', (
      select count(*) from public.lead_captures where created_at >= v_since
    ),

    'recent_searches', (
      select coalesce(jsonb_agg(jsonb_build_object('q', q, 'count', n) order by n desc), '[]'::jsonb)
      from (
        select lower(e.meta->>'q') as q, count(*) as n
        from public.analytics_events e
        where e.type = 'search' and e.created_at >= v_since and e.meta->>'q' <> ''
        group by 1 order by n desc limit 15
      ) s
    )
  ) into v_result;
  return v_result;
end;
$$;

revoke execute on function public.admin_analytics_summary(integer) from public, anon, authenticated;
grant execute on function public.admin_analytics_summary(integer) to service_role;
