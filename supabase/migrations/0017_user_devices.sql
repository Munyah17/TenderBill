-- Tenderpreneur App — device registry for the concurrent-session cap
-- Run after 0016_hero_banners.sql.
-- Each successful sign-in registers a device (identified by an httpOnly
-- cookie). When an account exceeds MAX_DEVICES distinct devices, the login
-- route revokes the older sessions via the GoTrue admin API. Rows are written
-- exclusively by backend service-role code; clients get no table access.

create table if not exists public.user_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key uuid not null,
  user_agent text not null default '' check (char_length(user_agent) <= 300),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_key)
);

comment on table public.user_devices is 'Login devices per account — backs the concurrent-session cap (anti account-sharing). Service-role writes only.';

create index if not exists user_devices_user_idx
  on public.user_devices (user_id, last_seen desc);

alter table public.user_devices enable row level security;
alter table public.user_devices force row level security;
revoke all on public.user_devices from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.user_devices to service_role;
