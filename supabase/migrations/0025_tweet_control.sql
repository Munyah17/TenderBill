-- Control-room state for the daily award-tweets cron (/api/cron/award-tweets).
-- award_tweet_settings: single-row config the admin console edits live.
-- award_tweet_runs:     append-only log of every run (scheduled or manual).
-- Service-role only: forced RLS, no client policies.

create table if not exists public.award_tweet_settings (
  id smallint primary key default 1 check (id = 1),
  enabled boolean not null default true,
  max_per_run integer not null default 15 check (max_per_run between 1 and 50),
  window_hours integer not null default 72 check (window_hours between 1 and 336),
  include_amount boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

comment on table public.award_tweet_settings is
  'Single-row config for the award-tweets cron: master switch, per-run cap, look-back window, amount line toggle. Service-role access only.';

insert into public.award_tweet_settings (id) values (1) on conflict (id) do nothing;

alter table public.award_tweet_settings enable row level security;
alter table public.award_tweet_settings force row level security;
revoke all on public.award_tweet_settings from public, anon, authenticated, service_role;
grant select, insert, update on public.award_tweet_settings to service_role;

create table if not exists public.award_tweet_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  triggered_by text not null default 'cron' check (triggered_by in ('cron', 'admin')),
  posted integer not null default 0,
  failed integer not null default 0,
  skipped boolean not null default false,
  detail jsonb not null default '{}'
);

comment on table public.award_tweet_runs is
  'Append-only log of award-tweets cron executions. Service-role access only.';

alter table public.award_tweet_runs enable row level security;
alter table public.award_tweet_runs force row level security;
revoke all on public.award_tweet_runs from public, anon, authenticated, service_role;
grant select, insert, update on public.award_tweet_runs to service_role;
