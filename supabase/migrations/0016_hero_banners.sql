-- Tender Bill App — admin-managed landing hero banners
-- Run after 0015_managed_plan_and_storage_fixes.sql.
-- Banner rows and images are managed exclusively through backend service-role
-- routes. The public homepage receives sanitized rows and signed image URLs;
-- browser clients receive no direct table or storage access.

create table if not exists public.hero_banners (
  id uuid primary key default gen_random_uuid(),
  eyebrow text not null default '' check (char_length(eyebrow) <= 80),
  title text not null check (btrim(title) <> '' and char_length(title) <= 160),
  subtitle text not null default '' check (char_length(subtitle) <= 500),
  primary_label text not null default '' check (char_length(primary_label) <= 60),
  primary_href text not null default '' check (char_length(primary_href) <= 500),
  secondary_label text not null default '' check (char_length(secondary_label) <= 60),
  secondary_href text not null default '' check (char_length(secondary_href) <= 500),
  image_path text,
  image_name text check (image_name is null or char_length(image_name) <= 255),
  image_type text check (image_type is null or char_length(image_type) <= 100),
  image_size bigint check (image_size is null or image_size >= 0),
  image_alt text not null default '' check (char_length(image_alt) <= 200),
  is_active boolean not null default true,
  sort_order integer not null default 1 check (sort_order between 1 and 999),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((primary_label = '') = (primary_href = '')),
  check ((secondary_label = '') = (secondary_href = '')),
  check (primary_href = '' or (primary_href ~ '^(#|/|https://)' and primary_href !~ '^//')),
  check (secondary_href = '' or (secondary_href ~ '^(#|/|https://)' and secondary_href !~ '^//'))
);

comment on table public.hero_banners is 'Platform-managed landing hero banners. Public reads are served only through sanitized backend APIs.';
comment on column public.hero_banners.image_path is 'Private object path in the hero-banners storage bucket. Never returned to clients.';

create index if not exists hero_banners_active_order_idx
  on public.hero_banners (sort_order, created_at)
  where is_active;

alter table public.hero_banners enable row level security;
alter table public.hero_banners force row level security;
revoke all on public.hero_banners from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.hero_banners to service_role;

-- Keep the SQL permission mirror aligned with lib/permissions.ts.
create or replace function public.has_platform_permission(_permission text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  _role public.platform_role_t;
  _base text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save',
    'bids.view','bids.create','bids.edit','docs.view','docs.upload',
    'pricing.manage','analytics.view'
  ];
  _allowed text[];
begin
  select platform_role into _role from public.profiles
  where id = auth.uid() and is_active;
  if _role is null then return false; end if;
  if _role = 'super_admin' then return true; end if;

  _allowed := _base || case _role
    when 'platform_admin' then array[
      'admin.users','admin.orgs','admin.sync','admin.support','admin.audit','admin.content','tenderdata.manage'
    ]
    when 'tender_data_manager' then array['admin.sync','tenderdata.manage']
    when 'support_officer' then array['admin.support']
    when 'egp_officer' then array['procure.manage','recommend.view']
    else array[]::text[]
  end;
  return _permission = any(_allowed);
end;
$$;
revoke execute on function public.has_platform_permission(text) from public, anon;
grant execute on function public.has_platform_permission(text) to authenticated, service_role;

create or replace function public.set_hero_banner_updated_at()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.set_hero_banner_updated_at() from public, anon;
grant execute on function public.set_hero_banner_updated_at() to authenticated, service_role;

drop trigger if exists trg_hero_banners_updated_at on public.hero_banners;
create trigger trg_hero_banners_updated_at
  before update on public.hero_banners
  for each row execute function public.set_hero_banner_updated_at();

-- The public slider may expose at most ten active banners. An advisory
-- transaction lock prevents simultaneous activations from racing past the cap.
create or replace function public.enforce_hero_banner_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare active_count integer;
begin
  if not new.is_active then
    return new;
  end if;

  perform pg_advisory_xact_lock(730016);
  select count(*) into active_count
  from public.hero_banners
  where is_active and id is distinct from new.id;

  if active_count >= 10 then
    raise exception 'At most 10 hero banners can be active';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_hero_banner_limit() from public, anon;
grant execute on function public.enforce_hero_banner_limit() to authenticated, service_role;

drop trigger if exists trg_enforce_hero_banner_limit on public.hero_banners;
create trigger trg_enforce_hero_banner_limit
  before insert or update on public.hero_banners
  for each row execute function public.enforce_hero_banner_limit();

-- Private media bucket. The service role bypasses storage policies, so no
-- client-facing storage.objects policies are created for this bucket.
insert into storage.buckets (id, name, public)
values ('hero-banners', 'hero-banners', false)
on conflict (id) do update set public = false;
