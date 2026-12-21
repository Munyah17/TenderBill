
-- ================================================================
-- 0001_rbac_foundation.sql
-- ================================================================
-- Tender Bill App — RBAC foundation
-- Run once in the Supabase SQL editor (or via `supabase db push`).
-- Covers: profiles, organisations, memberships, invites, configurable role
-- permissions, tenders store, sync runs, bids, tasks, documents, notifications,
-- audit log. RLS enabled on every table.

create extension if not exists pgcrypto;

-- ============ types ============
create type platform_role_t as enum ('super_admin','platform_admin','tender_data_manager','support_officer');
create type org_role_t as enum ('owner','admin','bid_manager','bid_preparation','finance','compliance','executive','viewer');
create type bid_status_t as enum ('draft','preparing','in_review','pending_approval','approved','submitted','awarded','unsuccessful','withdrawn');
create type account_type_t as enum ('individual','business');

-- ============ profiles ============
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  account_type account_type_t not null default 'individual',
  platform_role platform_role_t,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_platform_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and platform_role is not null and is_active
  );
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and platform_role in ('super_admin','platform_admin') and is_active
  );
$$;

create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_platform_admin());

-- prevent users escalating their own platform role / active flag
revoke update (platform_role, is_active, account_type) on public.profiles from authenticated;

-- ============ organisations ============
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  reg_number text not null default '',
  tax_number text not null default '',
  praz_category text not null default '',
  address text not null default '',
  city text not null default '',
  phone text not null default '',
  email text not null default '',
  contact_person text not null default '',
  business_sectors text[] not null default '{}',
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.organizations enable row level security;

create table public.org_members (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role org_role_t not null default 'viewer',
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
alter table public.org_members enable row level security;

create or replace function public.is_org_member(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_members
                 where org_id = _org and user_id = auth.uid());
$$;

create or replace function public.my_org_role(_org uuid)
returns org_role_t language sql stable security definer set search_path = '' as $$
  select role from public.org_members
  where org_id = _org and user_id = auth.uid() limit 1;
$$;

create or replace function public.is_org_admin(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(public.my_org_role(_org) in ('owner','admin'), false);
$$;

create policy orgs_select on public.organizations for select to authenticated
  using (public.is_org_member(id) or public.is_platform_staff());
create policy orgs_insert on public.organizations for insert to authenticated
  with check (created_by = auth.uid());
create policy orgs_update on public.organizations for update to authenticated
  using (public.is_org_admin(id) or public.is_platform_admin())
  with check (public.is_org_admin(id) or public.is_platform_admin());

create policy members_select on public.org_members for select to authenticated
  using (user_id = auth.uid() or public.is_org_member(org_id) or public.is_platform_staff());
create policy members_insert on public.org_members for insert to authenticated
  with check (public.is_org_admin(org_id));
create policy members_update on public.org_members for update to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy members_delete on public.org_members for delete to authenticated
  using (public.is_org_admin(org_id) or user_id = auth.uid());

-- declared after org_members exists: users can also see profiles of their org-mates
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_platform_staff()
         or exists (select 1 from public.org_members m1
                    join public.org_members m2 on m2.org_id = m1.org_id
                    where m1.user_id = auth.uid() and m2.user_id = profiles.id));

-- creator becomes owner automatically
create or replace function public.handle_new_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role) values (new.id, new.created_by, 'owner');
  update public.profiles set account_type = 'business' where id = new.created_by;
  return new;
end;
$$;
create trigger trg_new_org after insert on public.organizations
  for each row execute function public.handle_new_org();

-- ============ invites ============
create table public.org_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  email text not null,
  role org_role_t not null default 'viewer',
  invited_by uuid not null references auth.users(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.org_invites enable row level security;

create policy invites_org_admins on public.org_invites for all to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy invites_self_select on public.org_invites for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email','')) and accepted_at is null);

-- accept invite: adds membership, marks invite accepted (callable via rpc)
create or replace function public.accept_invite(_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  select * into i from public.org_invites
   where id = _invite and accepted_at is null
     and lower(email) = lower(coalesce(auth.jwt() ->> 'email',''));
  if not found then raise exception 'invite not found'; end if;
  insert into public.org_members (org_id, user_id, role, invited_by)
  values (i.org_id, auth.uid(), i.role, i.invited_by)
  on conflict (org_id, user_id) do update set role = excluded.role;
  update public.org_invites set accepted_at = now() where id = i.id;
  update public.profiles set account_type = 'business' where id = auth.uid();
end;
$$;
revoke execute on function public.accept_invite(uuid) from anon;
grant execute on function public.accept_invite(uuid) to authenticated;

-- ============ per-org configurable role permissions ============
create table public.org_role_permissions (
  org_id uuid not null references public.organizations(id) on delete cascade,
  role org_role_t not null,
  permission text not null,
  allowed boolean not null,
  primary key (org_id, role, permission)
);
alter table public.org_role_permissions enable row level security;
create policy orp_select on public.org_role_permissions for select to authenticated
  using (public.is_org_member(org_id));
create policy orp_write on public.org_role_permissions for all to authenticated
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- ============ tenders store (sync history — never hard-deleted) ============
create table public.tenders (
  id text primary key,
  control_number text not null default '',
  title text not null default '',
  category_codes text[] not null default '{}',
  category_names text[] not null default '{}',
  procuring_entity text not null default '',
  scope text not null default '',
  publish_date text not null default '',
  closing_date text not null default '',
  closing_ts timestamptz,
  priority_categories text[] not null default '{}',
  detail jsonb,
  source_available boolean not null default true,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.tenders enable row level security;
create policy tenders_read on public.tenders for select to authenticated using (true);
create policy tenders_manage on public.tenders for update to authenticated
  using (public.is_platform_staff()) with check (public.is_platform_staff());
-- inserts handled by service role (scanner) only

create index tenders_closing_idx on public.tenders (closing_ts);
create index tenders_entity_idx on public.tenders (procuring_entity);

-- ============ sync runs ============
create table public.sync_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  pages_total int not null default 0,
  pages_done int not null default 0,
  tenders_found int not null default 0,
  new_tenders int not null default 0,
  updated_tenders int not null default 0,
  error text
);
alter table public.sync_runs enable row level security;
create policy sync_runs_read on public.sync_runs for select to authenticated using (true);
-- writes service-role only (no policy)

-- ============ bids ============
create table public.bids (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id),   -- owner (individual bids: org_id null)
  tender_id text not null,
  tender_title text not null default '',
  tender_entity text not null default '',
  tender_closing text not null default '',
  status bid_status_t not null default 'draft',
  prices jsonb not null default '[]',
  checklist jsonb not null default '[]',
  currency text not null default 'USD',
  notes text not null default '',
  assigned_to uuid references auth.users(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bids enable row level security;

create policy bids_select on public.bids for select to authenticated
  using (user_id = auth.uid() or assigned_to = auth.uid()
         or (org_id is not null and public.is_org_member(org_id))
         or public.is_platform_staff());
create policy bids_insert on public.bids for insert to authenticated
  with check (created_by = auth.uid()
              and (org_id is null or public.is_org_member(org_id)));
create policy bids_update on public.bids for update to authenticated
  using (created_by = auth.uid() or assigned_to = auth.uid()
         or (org_id is not null and public.is_org_member(org_id)))
  with check (created_by = auth.uid() or assigned_to = auth.uid()
              or (org_id is not null and public.is_org_member(org_id)));
create policy bids_delete on public.bids for delete to authenticated
  using (created_by = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)));

create table public.bid_tasks (
  id uuid primary key default gen_random_uuid(),
  bid_id uuid not null references public.bids(id) on delete cascade,
  title text not null,
  assignee uuid references auth.users(id),
  done boolean not null default false,
  due_date date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.bid_tasks enable row level security;
create policy tasks_all on public.bid_tasks for all to authenticated
  using (exists (select 1 from public.bids b where b.id = bid_id and
         (b.user_id = auth.uid() or (b.org_id is not null and public.is_org_member(b.org_id)))))
  with check (exists (select 1 from public.bids b where b.id = bid_id and
         (b.user_id = auth.uid() or (b.org_id is not null and public.is_org_member(b.org_id)))));

create table public.bid_comments (
  id uuid primary key default gen_random_uuid(),
  bid_id uuid not null references public.bids(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.bid_comments enable row level security;
create policy comments_all on public.bid_comments for all to authenticated
  using (exists (select 1 from public.bids b where b.id = bid_id and
         (b.user_id = auth.uid() or (b.org_id is not null and public.is_org_member(b.org_id)))))
  with check (user_id = auth.uid() and exists (select 1 from public.bids b where b.id = bid_id and
         (b.user_id = auth.uid() or (b.org_id is not null and public.is_org_member(b.org_id)))));

-- ============ document vault ============
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  doc_type text not null default 'other',     -- tax_clearance|nssa|praz|licence|certificate|other
  name text not null,
  reference text not null default '',
  issued_on date,
  expires_on date,
  storage_path text,
  created_at timestamptz not null default now()
);
alter table public.documents enable row level security;
create policy documents_select on public.documents for select to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy documents_insert on public.documents for insert to authenticated
  with check (user_id = auth.uid() and (org_id is null or public.is_org_member(org_id)));
create policy documents_update on public.documents for update to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy documents_delete on public.documents for delete to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_admin(org_id)));

-- ============ follows / saved searches / notifications ============
create table public.followed_tenders (
  user_id uuid not null references auth.users(id),
  tender_id text not null,
  kind text not null default 'watchlist',   -- watchlist|favourite
  created_at timestamptz not null default now(),
  primary key (user_id, tender_id, kind)
);
alter table public.followed_tenders enable row level security;
create policy followed_all on public.followed_tenders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  name text not null,
  filters jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.saved_searches enable row level security;
create policy saved_searches_all on public.saved_searches for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  type text not null default 'info',
  title text not null,
  body text not null default '',
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ============ audit log ============
create table public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete set null,
  user_id uuid references auth.users(id),
  action text not null,
  entity text not null default '',
  entity_id text not null default '',
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.audit_log enable row level security;
create policy audit_insert on public.audit_log for insert to authenticated
  with check (user_id = auth.uid());
create policy audit_select on public.audit_log for select to authenticated
  using (public.is_platform_staff()
         or (org_id is not null and public.is_org_admin(org_id)));

-- ============ new-user bootstrap ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, platform_role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case when not exists (select 1 from public.profiles where platform_role = 'super_admin')
         then 'super_admin'::public.platform_role_t else null end
  );
  return new;
end;
$$;
create trigger trg_new_user after insert on auth.users
  for each row execute function public.handle_new_user();

-- ================================================================
-- 0002_direct_tenders.sql
-- ================================================================
-- Tender Bill App — direct tender listings + expanded roles
-- Run after 0001_rbac_foundation.sql.
-- Adds the PRAZ/eGP officer platform role, the tender vendor org role, and the
-- direct_tenders table where vendors post listings that officers review and
-- publish alongside scraped eGP tenders.

-- ============ new role values ============
alter type platform_role_t add value if not exists 'egp_officer';
alter type org_role_t add value if not exists 'vendor';

-- ============ direct tender listings ============
create table public.direct_tenders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  title text not null,
  reference text not null default '',
  procuring_entity text not null,
  description text not null default '',
  category_names text[] not null default '{}',
  closing_ts timestamptz,
  closing_date text not null default '',
  delivery_location text not null default '',
  contact_email text not null default '',
  contact_phone text not null default '',
  status text not null default 'pending' check (status in ('pending','published','rejected','closed')),
  rejection_reason text not null default '',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.direct_tenders enable row level security;

-- everyone can browse published listings; members see their own org's listings
-- in any state; platform staff see everything
create policy direct_tenders_select on public.direct_tenders for select to authenticated
  using (status = 'published' or public.is_org_member(org_id) or public.is_platform_staff());

-- org members post listings for their own organisation as themselves
create policy direct_tenders_insert on public.direct_tenders for insert to authenticated
  with check (public.is_org_member(org_id) and created_by = auth.uid());

-- org members edit/close their listings; platform staff approve/reject
create policy direct_tenders_update on public.direct_tenders for update to authenticated
  using (public.is_org_member(org_id) or public.is_platform_staff())
  with check (public.is_org_member(org_id) or public.is_platform_staff());

-- org admins tidy up unpublished listings; platform staff moderate
create policy direct_tenders_delete on public.direct_tenders for delete to authenticated
  using (public.is_org_admin(org_id) or public.is_platform_staff());

create index direct_tenders_status_closing_idx on public.direct_tenders (status, closing_ts);
create index direct_tenders_org_idx on public.direct_tenders (org_id);

-- ================================================================
-- 0003_subscriptions.sql
-- ================================================================
-- Tender Bill App — subscription tiers (Free vs Pro)
-- Run after 0002_direct_tenders.sql.
-- Pro users (or members of Pro organisations) can auto-generate ready-to-submit
-- bid documents; free users can view tenders and guides but prepare bids manually.

alter table public.profiles
  add column if not exists subscription_tier text not null default 'free'
    check (subscription_tier in ('free', 'pro'));

alter table public.organizations
  add column if not exists subscription_tier text not null default 'free'
    check (subscription_tier in ('free', 'pro'));

-- ================================================================
-- 0004_managed_service.sql
-- ================================================================
-- Tender Bill App — Managed "Done-For-You" bid service
-- Run after 0003_subscriptions.sql.
-- Adds the 'managed' subscription tier and managed_requests, where clients ask
-- the platform's consultants to prepare & submit a bid on their behalf.
-- Commercial terms captured per request: subscription + success fee % of the
-- awarded contract value + client-funded disbursements (bid security, SPOC
-- fees, tools/materials needed to apply).

-- ============ widen subscription tiers ============
alter table public.profiles drop constraint if exists profiles_subscription_tier_check;
alter table public.profiles add constraint profiles_subscription_tier_check
  check (subscription_tier in ('free', 'pro', 'managed'));

alter table public.organizations drop constraint if exists organizations_subscription_tier_check;
alter table public.organizations add constraint organizations_subscription_tier_check
  check (subscription_tier in ('free', 'pro', 'managed'));

-- ============ managed bid service requests ============
create type managed_status_t as enum (
  'requested',   -- client asked for the service
  'quoted',      -- platform sent terms (success fee %, scope)
  'accepted',    -- client accepted the quote — work begins
  'declined',    -- client declined the quote
  'in_progress', -- consultants preparing the bid
  'submitted',   -- bid submitted on eGP
  'awarded',     -- won — success fee invoiceable
  'unsuccessful',
  'cancelled'
);

create table public.managed_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  tender_id text not null,
  tender_title text not null default '',
  tender_entity text not null default '',
  tender_closing text not null default '',
  message text not null default '',           -- client notes / requirements
  status managed_status_t not null default 'requested',
  success_fee_pct numeric(5,2) not null default 3.00,
  quote_notes text not null default '',       -- consultant terms incl. disbursements clause
  handled_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.managed_requests enable row level security;

create index managed_requests_status_idx on public.managed_requests (status);
create index managed_requests_org_idx on public.managed_requests (org_id);

create policy managed_select on public.managed_requests for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_member(org_id))
         or public.is_platform_staff());

create policy managed_insert on public.managed_requests for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_member(org_id)));

create policy managed_update on public.managed_requests for update to authenticated
  using (public.is_platform_staff()
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)))
  with check (public.is_platform_staff()
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)));

-- ================================================================
-- 0005_consultant_marketplace.sql
-- ================================================================
-- Tender Bill App — consultant marketplace for the Managed bid service
-- Run after 0004_managed_service.sql.
-- Consultants apply, get verified by platform staff, then get assigned
-- managed_requests. The platform takes a reduced success fee (platform_fee_pct,
-- default 0.5%) on consultant-brokered engagements. Access is gated both ways:
-- consultants only ever see requests assigned to them, and clients never see
-- the consultant roster.

-- ============ consultant profiles ============
create type consultant_status_t as enum ('pending', 'verified', 'suspended');

create table public.consultant_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  specialisation text not null default '',
  rate_notes text not null default '',
  status consultant_status_t not null default 'pending',
  verified_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.consultant_profiles enable row level security;

-- strict two-way gating: owner + platform staff only
create policy consultants_select on public.consultant_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_platform_staff());
create policy consultants_insert on public.consultant_profiles for insert to authenticated
  with check (user_id = auth.uid());
create policy consultants_update on public.consultant_profiles for update to authenticated
  using (user_id = auth.uid() or public.is_platform_staff())
  with check (user_id = auth.uid() or public.is_platform_staff());

create or replace function public.is_verified_consultant()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.consultant_profiles
                 where user_id = auth.uid() and status = 'verified');
$$;

-- ============ request assignment + platform fee ============
alter table public.managed_requests
  add column if not exists assigned_consultant uuid references auth.users(id),
  add column if not exists platform_fee_pct numeric(5,2) not null default 3.00,
  add column if not exists consultant_notes text not null default '';

-- assigned consultants can read their assigned requests (in addition to the
-- existing client/staff select policy)
create policy managed_consultant_select on public.managed_requests for select to authenticated
  using (assigned_consultant = auth.uid());
create policy managed_consultant_update on public.managed_requests for update to authenticated
  using (assigned_consultant = auth.uid())
  with check (assigned_consultant = auth.uid());

-- fee & assignment columns are platform-managed: nobody else may change them
create or replace function public.protect_managed_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_staff() then
    if new.success_fee_pct is distinct from old.success_fee_pct
       or new.platform_fee_pct is distinct from old.platform_fee_pct
       or new.assigned_consultant is distinct from old.assigned_consultant then
      raise exception 'quote and assignment fields are platform-managed';
    end if;
  end if;
  return new;
end;
$$;
create trigger trg_managed_quote_protect before update on public.managed_requests
  for each row execute function public.protect_managed_quote();

-- ================================================================
-- 0006_document_files.sql
-- ================================================================
-- Tender Bill App — file storage for the compliance document vault
-- Run after 0005_consultant_marketplace.sql.
-- Paid users store the actual files (scans, PDFs) behind each vault entry in a
-- private `documents` bucket. Object paths are `{scope}/{document_id}` where
-- scope is `org-{org_id}` or `user-{user_id}` — the access function gates reads
-- and writes to the owning user or org members only.

alter table public.documents
  add column if not exists file_name text,
  add column if not exists file_size bigint,
  add column if not exists file_type text;

insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return true;
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid);
  end if;
  return false;
exception when others then
  return false;
end;
$$;

create policy docs_objects_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name))
  with check (bucket_id = 'documents' and public.doc_storage_access(name));
create policy docs_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.doc_storage_access(name));

-- ================================================================
-- 0007_listing_fees.sql
-- ================================================================
-- Tender Bill App — publishing fee for private tender listings
-- Run after 0006_document_files.sql.
-- Publishing a private listing is free for paid (Pro/Managed) workspaces.
-- Free-tier organisations pay a once-off US$20 publishing fee per listing:
-- their submission is held in `awaiting_payment` until platform staff confirm
-- payment, then it enters the normal officer review queue as `pending`.

alter table public.direct_tenders drop constraint direct_tenders_status_check;
alter table public.direct_tenders add constraint direct_tenders_status_check
  check (status in ('pending', 'awaiting_payment', 'published', 'rejected', 'closed'));

alter table public.direct_tenders
  add column if not exists publish_fee_usd numeric(8,2) not null default 0,
  add column if not exists fee_paid boolean not null default false;

-- Existing and paid-tier listings carry no fee obligation
update public.direct_tenders set fee_paid = true where publish_fee_usd = 0;

-- ================================================================
-- 0008_paid_tools.sql
-- ================================================================
-- Tender Bill App — paid tools: preferences, price estimates, generated docs
-- Run after 0007_listing_fees.sql.
-- 1) profiles.preferences stores each user's preferred industries,
--    procurement types and keywords for the personalised tender feed.
-- 2) price_items is a curated estimate database (USD) covering Zimbabwe,
--    South Africa and China — indicative prices for BoQ/BoM drafting.
-- 3) generated_docs persists BoQ / BoM / invoice / quotation drafts.

alter table public.profiles
  add column if not exists preferences jsonb not null default '{}';

-- ============ price estimate database ============
create table public.price_items (
  id bigint generated always as identity primary key,
  category text not null,           -- ict|cctv|solar|networking|maintenance|construction|stationery|vehicles|medical|labour
  item text not null,
  spec text not null default '',
  unit text not null default 'each',
  price_zw numeric(12,2) not null,  -- indicative USD estimate, Zimbabwe market
  price_za numeric(12,2) not null,  -- indicative USD estimate, South Africa
  price_cn numeric(12,2) not null,  -- indicative USD estimate, China (FOB-style)
  source_note text not null default 'Indicative market estimate'
);
alter table public.price_items enable row level security;
-- readable by any signed-in user; the API enforces the paid-tier gate
create policy price_items_select on public.price_items for select to authenticated using (true);

insert into public.price_items (category, item, spec, unit, price_zw, price_za, price_cn, source_note) values
-- ICT hardware
('ict','Laptop (business class)','Intel i5 / 8GB / 256GB SSD','each',850,700,480,'Indicative'),
('ict','Laptop (entry level)','Celeron / 8GB / 256GB','each',450,380,260,'Indicative'),
('ict','Desktop computer','i5 / 8GB / 256GB + monitor','set',700,580,420,'Indicative'),
('ict','LED monitor','24 inch FHD','each',150,120,85,'Indicative'),
('ict','Multifunction laser printer','Print/scan/copy A4','each',350,290,190,'Indicative'),
('ict','Laser toner cartridge','Compatible, ~1.5k pages','each',80,60,22,'Indicative'),
('ict','UPS backup unit','1500VA line-interactive','each',150,120,70,'Indicative'),
('ict','Tablet','10 inch, 64GB','each',300,240,130,'Indicative'),
('ict','Projector','3000+ lumens, HDMI','each',450,380,240,'Indicative'),
('ict','Rack server','Entry tower/1U, 16GB','each',2500,2100,1400,'Indicative'),
('ict','External hard drive','2TB USB 3.0','each',95,75,45,'Indicative'),
('ict','Heavy-duty shredder','Cross-cut, 20L bin','each',220,180,110,'Indicative'),
-- Software & licensing
('software','Office suite licence','Per user, annual','user/yr',180,150,60,'Indicative'),
('software','Endpoint antivirus','Per device, annual','device/yr',40,32,12,'Indicative'),
('software','Website design & build','5-10 page business site','job',3000,2600,1200,'Indicative'),
('software','Custom software development','Mid-senior dev day rate','day',350,300,150,'Indicative'),
('software','Accounting/ERP setup','Small org implementation','job',4500,4000,2000,'Indicative'),
-- CCTV & security
('cctv','IP camera','4MP PoE dome/bullet','each',90,70,32,'Indicative'),
('cctv','Analog HD camera','2MP bullet','each',55,42,18,'Indicative'),
('cctv','NVR recorder','16 channel PoE','each',400,330,160,'Indicative'),
('cctv','DVR recorder','8 channel','each',220,180,95,'Indicative'),
('cctv','Surveillance HDD','4TB surveillance grade','each',130,105,62,'Indicative'),
('cctv','Access control kit','Controller + reader + locks','set',750,620,320,'Indicative'),
('cctv','Biometric reader','Fingerprint, standalone','each',280,230,95,'Indicative'),
('cctv','Intruder alarm kit','Panel + PIRs + siren','set',380,300,140,'Indicative'),
('cctv','Electric fence energizer','8J dual zone','each',420,340,190,'Indicative'),
('cctv','Electric fence installation','Materials + labour','per m',20,16,10,'Indicative'),
('cctv','Boom gate','Automatic barrier, 4-6m','each',2200,1850,900,'Indicative'),
('cctv','CCTV installation labour','Per camera point','point',45,40,15,'Indicative'),
-- Solar & energy
('solar','Solar panel','550W mono half-cell','each',150,120,70,'Indicative'),
('solar','Hybrid inverter','5kVA 48V','each',800,660,380,'Indicative'),
('solar','Hybrid inverter','3kVA 24V','each',450,380,240,'Indicative'),
('solar','Lithium battery','5kWh LiFePO4 wall/rack','each',1400,1200,750,'Indicative'),
('solar','Gel battery','200Ah 12V','each',350,290,160,'Indicative'),
('solar','Charge controller','60A MPPT','each',120,95,45,'Indicative'),
('solar','Solar water pump','Submersible, 0.75-1.5kW','each',1200,1000,550,'Indicative'),
('solar','Solar geyser','150L high pressure','each',950,800,480,'Indicative'),
('solar','Solar mounting kit','Roof rail set per panel','panel',35,28,12,'Indicative'),
('solar','DC/solar cabling','6mm twin, per metre','per m',2.5,2,0.8,'Indicative'),
('solar','Generator','6.5kVA diesel/petrol','each',1500,1250,620,'Indicative'),
('solar','Solar installation labour','Per kW installed','kW',80,90,40,'Indicative'),
-- Networking & comms
('networking','Cat6 cable','305m box UTP','box',95,78,45,'Indicative'),
('networking','Cat6 termination point','Cable + socket + labour','point',35,30,12,'Indicative'),
('networking','Network switch','24-port gigabit managed','each',260,210,95,'Indicative'),
('networking','Network switch','8-port gigabit','each',55,45,18,'Indicative'),
('networking','Wi-Fi access point','Ceiling, dual-band','each',150,120,55,'Indicative'),
('networking','Router/firewall','SMB VPN router','each',220,180,85,'Indicative'),
('networking','Fibre optic cable','Per metre, incl. laying','per m',4,3.2,1.5,'Indicative'),
('networking','PABX system','8-32 extension IP PBX','each',850,700,350,'Indicative'),
('networking','Two-way radio','UHF handheld','each',180,150,60,'Indicative'),
('networking','Network cabinet','12U wall mount + PDU','each',190,160,75,'Indicative'),
-- Construction & works (BoQ staples)
('construction','Cement','50kg bag, PC42.5','bag',11,9.5,7.5,'Indicative'),
('construction','Common brick','Standard clay','each',0.38,0.3,0.22,'Indicative'),
('construction','Face brick','Plaster/face','each',0.55,0.45,0.3,'Indicative'),
('construction','Pit sand','Per cubic metre','m3',22,18,12,'Indicative'),
('construction','River sand','Per cubic metre','m3',25,20,13,'Indicative'),
('construction','Concrete stone','3/4 inch, per cubic metre','m3',30,24,15,'Indicative'),
('construction','Deformed rebar','Y12 high-tensile','kg',1.2,1.05,0.75,'Indicative'),
('construction','IBR roofing sheet','0.47mm Chromadek','per m',9,7.5,4.5,'Indicative'),
('construction','Roofing timber','38x114 SA pine','per m',3.2,2.8,1.8,'Indicative'),
('construction','Interior paint','20L premium acrylic','bucket',75,65,35,'Indicative'),
('construction','PVC pipe','110mm soil, 6m length','each',28,23,12,'Indicative'),
('construction','Copper piping','15mm, per metre','per m',6,5,2.8,'Indicative'),
('construction','Borehole drilling','Incl. casing, Harare area','per m',35,42,20,'Indicative'),
('construction','Security fencing','Diamond mesh + posts','per m',18,15,8,'Indicative'),
('construction','Paving bricks','Interlocking 60mm','m2',12,10,6,'Indicative'),
-- Labour & services
('labour','General builder','Skilled, day rate','day',35,45,25,'Indicative'),
('labour','Electrician (registered)','Day rate','day',60,80,40,'Indicative'),
('labour','Plumber','Day rate','day',55,75,40,'Indicative'),
('labour','IT technician call-out','Per visit, Harare','visit',50,60,20,'Indicative'),
('labour','Guard (security services)','Per guard, monthly','month',280,420,250,'Indicative'),
('labour','Office cleaning','Per m2 monthly contract','m2/mo',0.6,0.8,0.4,'Indicative'),
-- Stationery & office
('stationery','A4 paper','80gsm, 5-ream box','box',28,24,16,'Indicative'),
('stationery','Office desk','1200mm laminate','each',200,170,90,'Indicative'),
('stationery','Office chair','High-back ergonomic','each',130,110,55,'Indicative'),
('stationery','Filing cabinet','4-drawer steel','each',180,150,70,'Indicative'),
('stationery','PPE set','Helmet + vest + boots','set',55,45,20,'Indicative'),
-- Vehicles & plant
('vehicles','Diesel','Per litre','litre',1.45,1.2,1.0,'Indicative'),
('vehicles','Petrol','Per litre','litre',1.5,1.25,1.05,'Indicative'),
('vehicles','Light truck tyre','7.50R16','each',160,140,75,'Indicative'),
('vehicles','Vehicle service kit','Filter + oil set','kit',85,75,45,'Indicative'),
-- Medical & consumables
('medical','Nitrile gloves','Box of 100','box',9,8,5,'Indicative'),
('medical','Surgical masks','Box of 50','box',8,7,4,'Indicative'),
('medical','First aid kit','Workplace medium','kit',65,55,30,'Indicative');

-- ============ generated documents (BoQ / BoM / invoice / quotation) ============
create table public.generated_docs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('boq','bom','invoice','quotation')),
  title text not null default '',
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.generated_docs enable row level security;
create policy generated_docs_select on public.generated_docs for select to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy generated_docs_insert on public.generated_docs for insert to authenticated
  with check (user_id = auth.uid() and (org_id is null or public.is_org_member(org_id)));
create policy generated_docs_update on public.generated_docs for update to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)));
create policy generated_docs_delete on public.generated_docs for delete to authenticated
  using (user_id = auth.uid() or (org_id is not null and public.is_org_admin(org_id)));

-- ================================================================
-- 0009_approved_budget.sql
-- ================================================================
-- 0009: approved contract budget on synced tenders
-- eGP publishes "Approved Budget of the Contract" on some tender detail pages;
-- keep it so it survives restarts and can feed lists/analytics.

alter table public.tenders
  add column if not exists approved_budget text;

-- ================================================================
-- 0010_portals_and_awards.sql
-- ================================================================
-- 0010: portal boundaries + eGP tender awards
--
-- Portal model (enforced in code, backed by this data):
--   1. super_admin      — app owners/directors (platform plane, all powers)
--   2. platform staff   — employees running the app (platform plane, no role grants)
--   3. organisations    — tenant workspaces (org plane, zero platform powers)
--   4. general users    — personal workspaces (org plane, self only)
--   5. government orgs  — organisations flagged kind='government' for
--                         dedicated support handling and fee waivers

alter table public.organizations
  add column if not exists kind text not null default 'business'
    check (kind in ('business', 'government')),
  add column if not exists employee_count int check (employee_count is null or employee_count >= 0);

create index if not exists organizations_kind_idx on public.organizations (kind);

-- Public award notices scraped from eGP ("who won + when") linked back to tenders.
create table if not exists public.tender_awards (
  notice_id bigint primary key,
  tender_id text not null,
  title text not null default '',
  awardee text not null default '',
  award_date text not null default '',
  source_url text not null default '',
  first_seen timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tender_awards enable row level security;
-- Award outcomes are public transparency data — any signed-in user may read.
create policy tender_awards_read on public.tender_awards for select to authenticated using (true);
-- writes only via service role (scanner)

create index if not exists tender_awards_tender_idx on public.tender_awards (tender_id);

-- ================================================================
-- 0011_founding_admin.sql
-- ================================================================
-- 0011: protected founding super-administrator
--
-- The platform owner's account can never be deleted, deactivated or demoted
-- from super_admin. Matched by email so the protection holds regardless of
-- the account's id. The profiles trigger also fires on cascade deletes, which
-- blocks deletion of the underlying auth.users row.

create or replace function public.protect_founding_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(old.email) = 'munyamuzvidziwa19@gmail.com' then
    if tg_op = 'DELETE' then
      raise exception 'The founding administrator account cannot be deleted';
    end if;
    if new.platform_role is distinct from 'super_admin'::public.platform_role_t
       or new.is_active = false
       or lower(new.email) is distinct from lower(old.email) then
      raise exception 'The founding administrator account cannot be demoted, deactivated or re-identified';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_protect_founding_admin
  before update or delete on public.profiles
  for each row execute function public.protect_founding_admin();

-- ================================================================
-- 0012_usernames_and_api_keys.sql
-- ================================================================
-- Tender Bill App — usernames and integration API keys
-- Run after 0011_founding_admin.sql.

-- ============ profile usernames ============
alter table public.profiles add column if not exists username text;

-- Usernames are login identifiers: stable, lowercase, URL/token-safe.
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9_]{3,32}$');

create unique index if not exists profiles_username_key on public.profiles (username)
  where username is not null;

-- Preserve username metadata for newly registered users.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, username, platform_role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(lower(trim(coalesce(new.raw_user_meta_data ->> 'username', ''))), ''),
    case when not exists (select 1 from public.profiles where platform_role = 'super_admin'::public.platform_role_t)
         then 'super_admin'::public.platform_role_t else null end
  );
  return new;
end;
$$;

-- Founding administrator login handle. The account can still sign in by email;
-- this only adds the alternate identifier.
update public.profiles
set username = 'munyah'
where id = '873c32d7-6c70-4f91-b77a-5885682e0e73'::uuid
  and username is null;

-- The founding handle is part of the protected account identity.
create or replace function public.protect_founding_admin()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if lower(old.email) = 'munyamuzvidziwa19@gmail.com' then
    if tg_op = 'DELETE' then
      raise exception 'The founding administrator account cannot be deleted';
    end if;
    if new.platform_role is distinct from 'super_admin'::public.platform_role_t
       or new.is_active = false
       or lower(new.email) is distinct from lower(old.email)
       or new.username is distinct from old.username then
      raise exception 'The founding administrator account cannot be demoted, deactivated or re-identified';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

-- ============ integration API keys ============
create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default '{read}',
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.api_keys enable row level security;

alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (cardinality(scopes) > 0 and scopes <@ array['read','write']::text[]);
alter table public.api_keys drop constraint if exists api_keys_write_requires_org;
alter table public.api_keys add constraint api_keys_write_requires_org
  check (org_id is not null or not ('write' = any(scopes)));

create index if not exists api_keys_workspace_idx on public.api_keys (org_id, user_id);
create index if not exists api_keys_active_idx on public.api_keys (key_hash) where revoked_at is null;

-- Metadata is visible to the key creator, org admins for org-scoped keys, and
-- platform staff. Key secrets are never readable because only hashes are stored.
create policy api_keys_select on public.api_keys for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.is_platform_staff());
create policy api_keys_insert on public.api_keys for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_admin(org_id)));
create policy api_keys_update on public.api_keys for update to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.is_platform_staff())
  with check ((user_id = auth.uid()
              or (org_id is not null and public.is_org_admin(org_id))
              or public.is_platform_staff())
              and revoked_at is not null);

-- API clients may only revoke keys through the authenticated route; immutable
-- credential/workspace fields can never be rewritten under RLS. Service-role
-- last_used_at updates have auth.uid() = null and bypass this trigger.
create or replace function public.protect_api_key_row()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if new.user_id is distinct from old.user_id
       or new.org_id is distinct from old.org_id
       or new.name is distinct from old.name
       or new.prefix is distinct from old.prefix
       or new.key_hash is distinct from old.key_hash
       or new.scopes is distinct from old.scopes
       or new.last_used_at is distinct from old.last_used_at
       or new.created_at is distinct from old.created_at
       or new.revoked_at is null then
      raise exception 'API keys can only be revoked; credential fields are immutable';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_protect_api_key_row
  before update on public.api_keys
  for each row execute function public.protect_api_key_row();

-- PostgREST needs table privileges in addition to RLS policies. Existing
-- migrations relied on defaults that were absent on this project.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant all on tables to service_role;

-- ================================================================
-- 0013_rls_hardening.sql
-- ================================================================
-- Tender Bill App — emergency RLS hardening
-- Run after 0012_usernames_and_api_keys.sql.
-- Keeps the current transitional RLS model usable while closing direct
-- PostgREST bypasses for privileged fields, paid gates, moderation, and caps.

-- ============ shared paid-workspace check ============
create or replace function public.is_paid_workspace(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_platform_staff()
         or exists (
           select 1 from public.profiles p
           where p.id = auth.uid() and p.is_active and p.subscription_tier <> 'free'
         )
         or (
           _org is not null and exists (
             select 1 from public.organizations o
             where o.id = _org and o.is_active and o.subscription_tier <> 'free'
           )
         );
$$;
revoke execute on function public.is_paid_workspace(uuid) from public;
revoke execute on function public.is_paid_workspace(uuid) from anon;
grant execute on function public.is_paid_workspace(uuid) to authenticated, service_role;

-- ============ profiles: privileged fields are not self-service ============
create or replace function public.protect_profile_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'Profile identity fields are immutable';
  end if;

  if new.platform_role is distinct from old.platform_role
     and not exists (
       select 1 from public.profiles p
       where p.id = auth.uid() and p.is_active and p.platform_role = 'super_admin'::public.platform_role_t
     ) then
    raise exception 'Only a super administrator can change platform roles';
  end if;

  if (new.subscription_tier is distinct from old.subscription_tier
      or new.is_active is distinct from old.is_active
      or new.email is distinct from old.email)
     and not public.is_platform_admin() then
    raise exception 'Only platform administrators can change account privilege fields';
  end if;

  if new.account_type is distinct from old.account_type
     and not public.is_platform_admin()
     and current_setting('tb.internal_profile_write', true) <> 'on' then
    raise exception 'Only platform administrators can change account privilege fields';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_authz on public.profiles;
create trigger trg_protect_profile_authz
  before update on public.profiles
  for each row execute function public.protect_profile_authz();
revoke execute on function public.protect_profile_authz() from public, anon;
grant execute on function public.protect_profile_authz() to authenticated, service_role;

-- ============ organisations: plan/type/status are platform-controlled ============
create or replace function public.protect_organization_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    if new.subscription_tier is distinct from 'free'
       or new.kind is distinct from 'business'
       or new.is_active is distinct from true then
      raise exception 'Organisation plan, type and status are platform-managed';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.subscription_tier is distinct from old.subscription_tier
     or new.kind is distinct from old.kind
     or new.is_active is distinct from old.is_active then
    raise exception 'Organisation plan, type and status are platform-managed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_organization_authz on public.organizations;
create trigger trg_protect_organization_authz
  before insert or update on public.organizations
  for each row execute function public.protect_organization_authz();
revoke execute on function public.protect_organization_authz() from public, anon;
grant execute on function public.protect_organization_authz() to authenticated, service_role;

-- The original organisation trigger marks the creator as a business account.
-- Permit that one internal transition while still blocking direct self-edits.
create or replace function public.handle_new_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role)
  values (new.id, new.created_by, 'owner'::public.org_role_t);
  perform set_config('tb.internal_profile_write', 'on', true);
  update public.profiles set account_type = 'business'::public.account_type_t where id = new.created_by;
  return new;
end;
$$;
revoke execute on function public.handle_new_org() from public, anon;
grant execute on function public.handle_new_org() to authenticated, service_role;

-- ============ consultants: verification is platform-controlled ============
create or replace function public.protect_consultant_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.status is distinct from 'pending'::public.consultant_status_t
       or new.verified_by is not null then
      raise exception 'Consultant verification is platform-managed';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.status is distinct from old.status
     or new.verified_by is distinct from old.verified_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Consultant verification is platform-managed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_consultant_authz on public.consultant_profiles;
create trigger trg_protect_consultant_authz
  before insert or update on public.consultant_profiles
  for each row execute function public.protect_consultant_authz();
revoke execute on function public.protect_consultant_authz() from public, anon;
grant execute on function public.protect_consultant_authz() to authenticated, service_role;

-- ============ private listings: no self-publish or fee bypass ============
drop policy if exists direct_tenders_insert on public.direct_tenders;
create policy direct_tenders_insert on public.direct_tenders for insert to authenticated
  with check (public.is_org_member(org_id)
              and created_by = auth.uid()
              and (public.is_platform_staff()
                   or (status = 'awaiting_payment'
                       and publish_fee_usd = 20
                       and fee_paid = false)));

create or replace function public.protect_direct_tender_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.publish_fee_usd is distinct from old.publish_fee_usd
     or new.fee_paid is distinct from old.fee_paid
     or new.published_at is distinct from old.published_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Listing moderation and fee fields are platform-managed';
  end if;

  if new.status is distinct from old.status and new.status <> 'closed' then
    raise exception 'Only platform staff can change listing review status';
  end if;

  if old.status not in ('pending', 'awaiting_payment')
     and (new.title is distinct from old.title
          or new.reference is distinct from old.reference
          or new.procuring_entity is distinct from old.procuring_entity
          or new.description is distinct from old.description
          or new.category_names is distinct from old.category_names
          or new.closing_ts is distinct from old.closing_ts
          or new.closing_date is distinct from old.closing_date
          or new.delivery_location is distinct from old.delivery_location
          or new.contact_email is distinct from old.contact_email
          or new.contact_phone is distinct from old.contact_phone) then
    raise exception 'Only pending listings can be edited';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_direct_tender_authz on public.direct_tenders;
create trigger trg_protect_direct_tender_authz
  before update on public.direct_tenders
  for each row execute function public.protect_direct_tender_authz();
revoke execute on function public.protect_direct_tender_authz() from public, anon;
grant execute on function public.protect_direct_tender_authz() to authenticated, service_role;

drop policy if exists direct_tenders_delete on public.direct_tenders;
create policy direct_tenders_delete on public.direct_tenders for delete to authenticated
  using (public.is_platform_staff()
         or (public.is_org_admin(org_id)
             and status in ('pending', 'rejected', 'awaiting_payment')));

-- ============ managed requests: cap + staff-managed workflow fields ============
create or replace function public.enforce_managed_request_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare monthly_count integer;
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  if new.status is distinct from 'requested'::public.managed_status_t
     or new.success_fee_pct is distinct from 3.00
     or new.platform_fee_pct is distinct from 3.00
     or new.assigned_consultant is not null
     or new.handled_by is not null
     or new.quote_notes is distinct from ''
     or new.consultant_notes is distinct from '' then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  select count(*) into monthly_count
  from public.managed_requests r
  where r.created_at >= date_trunc('month', now())
    and r.status in ('requested','quoted','accepted','in_progress','submitted','awarded','unsuccessful')
    and ((new.org_id is not null and r.org_id = new.org_id)
         or (new.org_id is null and r.org_id is null and r.user_id = new.user_id));
  if monthly_count >= 4 then
    raise exception 'Monthly managed service limit reached';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_managed_request_insert_guard on public.managed_requests;
create trigger trg_managed_request_insert_guard
  before insert on public.managed_requests
  for each row execute function public.enforce_managed_request_insert();
revoke execute on function public.enforce_managed_request_insert() from public, anon;
grant execute on function public.enforce_managed_request_insert() to authenticated, service_role;

-- Replace the narrower quote-field guard from 0005 with full workflow rules.
create or replace function public.protect_managed_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
declare assignee boolean;
begin
  if auth.uid() is null or public.is_platform_staff() then
    return new;
  end if;

  assignee := old.assigned_consultant = auth.uid() and public.is_verified_consultant();

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.tender_id is distinct from old.tender_id
     or new.tender_title is distinct from old.tender_title
     or new.tender_entity is distinct from old.tender_entity
     or new.tender_closing is distinct from old.tender_closing
     or new.created_at is distinct from old.created_at
     or new.success_fee_pct is distinct from old.success_fee_pct
     or new.platform_fee_pct is distinct from old.platform_fee_pct
     or new.assigned_consultant is distinct from old.assigned_consultant
     or new.handled_by is distinct from old.handled_by
     or new.quote_notes is distinct from old.quote_notes then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  if new.consultant_notes is distinct from old.consultant_notes and not assignee then
    raise exception 'Only the assigned consultant can update consultant notes';
  end if;

  if new.status is distinct from old.status then
    if assignee then
      if new.status not in ('in_progress','submitted','awarded','unsuccessful') then
        raise exception 'Assigned consultants cannot set that status';
      end if;
    elsif new.status not in ('accepted','declined','cancelled') then
      raise exception 'Clients can only accept, decline or cancel a managed request';
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function public.protect_managed_quote() from public, anon;
grant execute on function public.protect_managed_quote() to authenticated, service_role;

-- ============ generated documents: paid-only at RLS level ============
drop policy if exists generated_docs_select on public.generated_docs;
create policy generated_docs_select on public.generated_docs for select to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
         and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_insert on public.generated_docs;
create policy generated_docs_insert on public.generated_docs for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_member(org_id))
              and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_update on public.generated_docs;
create policy generated_docs_update on public.generated_docs for update to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
         and public.is_paid_workspace(org_id))
  with check ((user_id = auth.uid() or (org_id is not null and public.is_org_member(org_id)))
              and public.is_paid_workspace(org_id));

drop policy if exists generated_docs_delete on public.generated_docs;
create policy generated_docs_delete on public.generated_docs for delete to authenticated
  using ((user_id = auth.uid() or (org_id is not null and public.is_org_admin(org_id)))
         and public.is_paid_workspace(org_id));

-- ============ vault storage: paid gate inside storage policy ============
create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if public.is_platform_staff() then
    return true;
  end if;
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null);
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid);
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_access(text) from public;
revoke execute on function public.doc_storage_access(text) from anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;

-- ================================================================
-- 0014_workspace_rls_hardening.sql
-- ================================================================
-- Tender Bill App — workspace RLS hardening
-- Run after 0013_rls_hardening.sql.
-- Encodes the app's role boundaries in Postgres so direct PostgREST calls
-- cannot bypass API-only checks for staff powers, org roles, paid tools,
-- bids/documents, team invites, or audit integrity.

-- ============ permission helpers mirroring lib/permissions.ts ============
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
      'admin.users','admin.orgs','admin.sync','admin.support','admin.audit','tenderdata.manage'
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

create or replace function public.has_workspace_permission(_org uuid, _permission text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  _role public.org_role_t;
  _override boolean;
  _tender_perms text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save'
  ];
  _personal_perms text[] := array[
    'tenders.view','tenders.save','tenders.follow','tenders.compare','searches.save',
    'bids.view','bids.create','bids.edit','docs.view','docs.upload',
    'pricing.manage','analytics.view'
  ];
  _allowed text[];
begin
  if _permission like 'admin.%' or _permission in ('tenderdata.manage','procure.manage') then
    return public.has_platform_permission(_permission);
  end if;
  if _org is null then
    return public.has_platform_permission(_permission) or _permission = any(_personal_perms);
  end if;

  select m.role into _role
  from public.org_members m
  join public.organizations o on o.id = m.org_id and o.is_active
  where m.org_id = _org and m.user_id = auth.uid();
  if _role is null then return false; end if;

  select allowed into _override from public.org_role_permissions
  where org_id = _org and role = _role and permission = _permission;
  if found then return _override; end if;

  _allowed := case _role
    when 'owner' then _tender_perms || array[
      'tenders.list',
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit','bids.approve','bids.delete',
      'pricing.manage','docs.view','docs.upload','compliance.manage',
      'team.view','team.invite','team.manage','org.profile.edit','org.billing',
      'analytics.view','recommend.view'
    ]
    when 'admin' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit','bids.approve','bids.delete',
      'pricing.manage','docs.view','docs.upload','compliance.manage',
      'team.view','team.invite','team.manage','org.profile.edit','org.billing','analytics.view'
    ]
    when 'bid_manager' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','bids.assign','bids.submit',
      'docs.view','docs.upload','team.view','team.invite','analytics.view'
    ]
    when 'bid_preparation' then _tender_perms || array[
      'bids.view','bids.create','bids.edit','docs.view','docs.upload','team.view'
    ]
    when 'finance' then _tender_perms || array[
      'bids.view','bids.edit','pricing.manage','docs.view','docs.upload','team.view','analytics.view'
    ]
    when 'compliance' then _tender_perms || array[
      'bids.view','compliance.manage','docs.view','docs.upload','team.view','analytics.view'
    ]
    when 'executive' then _tender_perms || array[
      'bids.view','bids.approve','docs.view','team.view','analytics.view'
    ]
    when 'viewer' then _tender_perms || array['bids.view','docs.view','team.view']
    when 'vendor' then _tender_perms || array[
      'tenders.list','bids.view','bids.create','bids.edit','docs.view','docs.upload',
      'team.view','team.invite','team.manage','org.profile.edit','analytics.view','recommend.view'
    ]
    else array[]::text[]
  end;
  return _permission = any(_allowed);
end;
$$;
revoke execute on function public.has_workspace_permission(uuid, text) from public, anon;
grant execute on function public.has_workspace_permission(uuid, text) to authenticated, service_role;

create or replace function public.bid_has_permission(_bid uuid, _permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bids b
    where b.id = _bid
      and ((b.org_id is null and b.user_id = auth.uid()
            and public.has_workspace_permission(null, _permission))
           or (b.org_id is not null and public.has_workspace_permission(b.org_id, _permission)))
  );
$$;
revoke execute on function public.bid_has_permission(uuid, text) from public, anon;
grant execute on function public.bid_has_permission(uuid, text) to authenticated, service_role;

-- ============ precise platform-staff boundaries ============
drop policy if exists tenders_manage on public.tenders;
create policy tenders_manage on public.tenders for update to authenticated
  using (public.has_platform_permission('tenderdata.manage'))
  with check (public.has_platform_permission('tenderdata.manage'));

drop policy if exists sync_runs_read on public.sync_runs;
create policy sync_runs_read on public.sync_runs for select to authenticated
  using (public.has_platform_permission('admin.sync') or public.has_platform_permission('tenderdata.manage'));

drop policy if exists audit_insert on public.audit_log;
drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log for select to authenticated
  using (public.has_platform_permission('admin.audit')
         or (org_id is not null and public.is_org_admin(org_id)));

-- Paid integration keys and paid price data can no longer be minted/read via
-- direct table access on the free tier.
drop policy if exists api_keys_insert on public.api_keys;
create policy api_keys_insert on public.api_keys for insert to authenticated
  with check (user_id = auth.uid()
              and (org_id is null or public.is_org_admin(org_id))
              and public.is_paid_workspace(org_id));

drop policy if exists price_items_select on public.price_items;
create policy price_items_select on public.price_items for select to authenticated
  using (public.is_paid_workspace(null));

-- Consultant review is account/support work, not a generic staff power.
create or replace function public.protect_consultant_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.status is distinct from 'pending'::public.consultant_status_t
       or new.verified_by is not null then
      raise exception 'Consultant verification is platform-managed';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id
     or new.status is distinct from old.status
     or new.verified_by is distinct from old.verified_by
     or new.created_at is distinct from old.created_at then
    raise exception 'Consultant verification is platform-managed';
  end if;
  return new;
end;
$$;

drop policy if exists consultants_select on public.consultant_profiles;
create policy consultants_select on public.consultant_profiles for select to authenticated
  using (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists consultants_update on public.consultant_profiles;
create policy consultants_update on public.consultant_profiles for update to authenticated
  using (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'))
  with check (user_id = auth.uid()
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

-- Listing moderation belongs to procure.manage (super_admin / eGP officer).
create or replace function public.protect_direct_tender_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.has_platform_permission('procure.manage') then
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.publish_fee_usd is distinct from old.publish_fee_usd
     or new.fee_paid is distinct from old.fee_paid
     or new.published_at is distinct from old.published_at
     or new.rejection_reason is distinct from old.rejection_reason then
    raise exception 'Listing moderation and fee fields are platform-managed';
  end if;

  if new.status is distinct from old.status and new.status <> 'closed' then
    raise exception 'Only platform staff can change listing review status';
  end if;

  if old.status not in ('pending', 'awaiting_payment')
     and (new.title is distinct from old.title
          or new.reference is distinct from old.reference
          or new.procuring_entity is distinct from old.procuring_entity
          or new.description is distinct from old.description
          or new.category_names is distinct from old.category_names
          or new.closing_ts is distinct from old.closing_ts
          or new.closing_date is distinct from old.closing_date
          or new.delivery_location is distinct from old.delivery_location
          or new.contact_email is distinct from old.contact_email
          or new.contact_phone is distinct from old.contact_phone) then
    raise exception 'Only pending listings can be edited';
  end if;
  return new;
end;
$$;

drop policy if exists direct_tenders_select on public.direct_tenders;
create policy direct_tenders_select on public.direct_tenders for select to authenticated
  using (status = 'published' or public.is_org_member(org_id)
         or public.has_platform_permission('procure.manage'));

drop policy if exists direct_tenders_insert on public.direct_tenders;
create policy direct_tenders_insert on public.direct_tenders for insert to authenticated
  with check (created_by = auth.uid()
              and ((public.has_platform_permission('procure.manage')
                    and public.is_org_member(org_id))
                   or (public.has_workspace_permission(org_id, 'tenders.list')
                       and status = 'awaiting_payment'
                       and publish_fee_usd = 20
                       and fee_paid = false)));

drop policy if exists direct_tenders_update on public.direct_tenders;
create policy direct_tenders_update on public.direct_tenders for update to authenticated
  using (public.has_platform_permission('procure.manage')
         or public.has_workspace_permission(org_id, 'tenders.list'))
  with check (public.has_platform_permission('procure.manage')
              or public.has_workspace_permission(org_id, 'tenders.list'));

drop policy if exists direct_tenders_delete on public.direct_tenders;
create policy direct_tenders_delete on public.direct_tenders for delete to authenticated
  using (public.has_platform_permission('procure.manage')
         or (public.is_org_admin(org_id)
             and status in ('pending', 'rejected', 'awaiting_payment')));

-- Managed requests are account/support work plus assigned consultants.
create or replace function public.enforce_managed_request_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare monthly_count integer;
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
    return new;
  end if;

  if new.status is distinct from 'requested'::public.managed_status_t
     or new.success_fee_pct is distinct from 3.00
     or new.platform_fee_pct is distinct from 3.00
     or new.assigned_consultant is not null
     or new.handled_by is not null
     or new.quote_notes is distinct from ''
     or new.consultant_notes is distinct from '' then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  select count(*) into monthly_count
  from public.managed_requests r
  where r.created_at >= date_trunc('month', now())
    and r.status in ('requested','quoted','accepted','in_progress','submitted','awarded','unsuccessful')
    and ((new.org_id is not null and r.org_id = new.org_id)
         or (new.org_id is null and r.org_id is null and r.user_id = new.user_id));
  if monthly_count >= 4 then
    raise exception 'Monthly managed service limit reached';
  end if;
  return new;
end;
$$;

create or replace function public.protect_managed_quote()
returns trigger language plpgsql security definer set search_path = '' as $$
declare assignee boolean;
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
    return new;
  end if;

  assignee := old.assigned_consultant = auth.uid() and public.is_verified_consultant();

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.tender_id is distinct from old.tender_id
     or new.tender_title is distinct from old.tender_title
     or new.tender_entity is distinct from old.tender_entity
     or new.tender_closing is distinct from old.tender_closing
     or new.created_at is distinct from old.created_at
     or new.success_fee_pct is distinct from old.success_fee_pct
     or new.platform_fee_pct is distinct from old.platform_fee_pct
     or new.assigned_consultant is distinct from old.assigned_consultant
     or new.handled_by is distinct from old.handled_by
     or new.quote_notes is distinct from old.quote_notes then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  if new.consultant_notes is distinct from old.consultant_notes and not assignee then
    raise exception 'Only the assigned consultant can update consultant notes';
  end if;

  if new.status is distinct from old.status then
    if assignee then
      if new.status not in ('in_progress','submitted','awarded','unsuccessful') then
        raise exception 'Assigned consultants cannot set that status';
      end if;
    elsif new.status not in ('accepted','declined','cancelled') then
      raise exception 'Clients can only accept, decline or cancel a managed request';
    end if;
  end if;
  return new;
end;
$$;

drop policy if exists managed_select on public.managed_requests;
create policy managed_select on public.managed_requests for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_member(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists managed_update on public.managed_requests;
create policy managed_update on public.managed_requests for update to authenticated
  using (public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support')
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)))
  with check (public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support')
         or user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id)));

-- ============ bids: role permissions, assignment and approval gates ============
create or replace function public.protect_bid_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.created_by is distinct from auth.uid()
       or new.assigned_to is not null then
      raise exception 'Bid ownership fields are server-managed';
    end if;
    if (new.status = 'approved'::public.bid_status_t
        and not public.has_workspace_permission(new.org_id, 'bids.approve'))
       or (new.status = 'submitted'::public.bid_status_t
           and not public.has_workspace_permission(new.org_id, 'bids.submit')) then
      raise exception 'You cannot set that bid status';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_by is distinct from old.created_by
     or new.tender_id is distinct from old.tender_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Bid ownership fields are immutable';
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    if not public.has_workspace_permission(new.org_id, 'bids.assign') then
      raise exception 'You cannot assign this bid';
    end if;
    if new.assigned_to is not null then
      if new.org_id is null then
        if new.assigned_to <> new.user_id then
          raise exception 'Assignees must belong to the active workspace';
        end if;
      elsif not exists (
        select 1 from public.org_members m
        where m.org_id = new.org_id and m.user_id = new.assigned_to
      ) then
        raise exception 'Assignees must belong to the active organisation';
      end if;
    end if;
  end if;

  if (new.status is distinct from old.status and new.status = 'approved'::public.bid_status_t
      and not public.has_workspace_permission(new.org_id, 'bids.approve'))
     or (new.status is distinct from old.status and new.status = 'submitted'::public.bid_status_t
         and not public.has_workspace_permission(new.org_id, 'bids.submit')) then
    raise exception 'You cannot set that bid status';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_bid_authz on public.bids;
create trigger trg_protect_bid_authz
  before insert or update on public.bids
  for each row execute function public.protect_bid_authz();
revoke execute on function public.protect_bid_authz() from public, anon;
grant execute on function public.protect_bid_authz() to authenticated, service_role;

drop policy if exists bids_select on public.bids;
create policy bids_select on public.bids for select to authenticated
  using (user_id = auth.uid()
         or assigned_to = auth.uid()
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.view')));

drop policy if exists bids_insert on public.bids;
create policy bids_insert on public.bids for insert to authenticated
  with check (created_by = auth.uid()
              and user_id = auth.uid()
              and ((org_id is null and public.has_workspace_permission(null, 'bids.create'))
                   or (org_id is not null and public.has_workspace_permission(org_id, 'bids.create'))));

drop policy if exists bids_update on public.bids;
create policy bids_update on public.bids for update to authenticated
  using ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'bids.edit'))
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.edit')))
  with check ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'bids.edit'))
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.edit')));

drop policy if exists bids_delete on public.bids;
create policy bids_delete on public.bids for delete to authenticated
  using ((org_id is null and created_by = auth.uid())
         or (org_id is not null and public.has_workspace_permission(org_id, 'bids.delete')));

drop policy if exists tasks_all on public.bid_tasks;
drop policy if exists tasks_select on public.bid_tasks;
create policy tasks_select on public.bid_tasks for select to authenticated
  using (public.bid_has_permission(bid_id, 'bids.view'));
drop policy if exists tasks_insert on public.bid_tasks;
create policy tasks_insert on public.bid_tasks for insert to authenticated
  with check (created_by = auth.uid() and public.bid_has_permission(bid_id, 'bids.edit'));
drop policy if exists tasks_update on public.bid_tasks;
create policy tasks_update on public.bid_tasks for update to authenticated
  using (public.bid_has_permission(bid_id, 'bids.edit'))
  with check (public.bid_has_permission(bid_id, 'bids.edit'));
drop policy if exists tasks_delete on public.bid_tasks;
create policy tasks_delete on public.bid_tasks for delete to authenticated
  using (public.bid_has_permission(bid_id, 'bids.edit'));

create or replace function public.protect_bid_task()
returns trigger language plpgsql security definer set search_path = '' as $$
declare _bid record;
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  select id, org_id, user_id into _bid from public.bids where id = coalesce(new.bid_id, old.bid_id);
  if tg_op = 'INSERT' then
    if new.created_by is distinct from auth.uid() then
      raise exception 'Task creator is server-managed';
    end if;
  else
    if new.id is distinct from old.id
       or new.bid_id is distinct from old.bid_id
       or new.created_by is distinct from old.created_by
       or new.created_at is distinct from old.created_at then
      raise exception 'Task ownership fields are immutable';
    end if;
  end if;
  if new.assignee is not null then
    if _bid.org_id is null then
      if new.assignee <> _bid.user_id then raise exception 'Assignees must belong to the active workspace'; end if;
    elsif not exists (select 1 from public.org_members m where m.org_id = _bid.org_id and m.user_id = new.assignee) then
      raise exception 'Assignees must belong to the active organisation';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_bid_task on public.bid_tasks;
create trigger trg_protect_bid_task
  before insert or update on public.bid_tasks
  for each row execute function public.protect_bid_task();
revoke execute on function public.protect_bid_task() from public, anon;
grant execute on function public.protect_bid_task() to authenticated, service_role;

drop policy if exists comments_all on public.bid_comments;
drop policy if exists comments_select on public.bid_comments;
create policy comments_select on public.bid_comments for select to authenticated
  using (public.bid_has_permission(bid_id, 'bids.view'));
drop policy if exists comments_insert on public.bid_comments;
create policy comments_insert on public.bid_comments for insert to authenticated
  with check (user_id = auth.uid() and public.bid_has_permission(bid_id, 'bids.view'));
-- No authenticated update/delete: comments are append-only outside service role.

-- ============ document vault permissions + paid file metadata ============
create or replace function public.protect_document_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
declare expected_path text;
begin
  if auth.uid() is null then return new; end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid()
       or new.storage_path is not null
       or new.file_name is not null
       or new.file_size is not null
       or new.file_type is not null then
      raise exception 'Document storage fields are server-managed';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Document ownership fields are immutable';
  end if;

  if new.storage_path is distinct from old.storage_path
     or new.file_name is distinct from old.file_name
     or new.file_size is distinct from old.file_size
     or new.file_type is distinct from old.file_type then
    if not public.is_paid_workspace(new.org_id) then
      raise exception 'File storage is a paid feature';
    end if;
    expected_path := coalesce('org-' || new.org_id::text, 'user-' || new.user_id::text) || '/' || new.id::text;
    if new.storage_path is not null and new.storage_path <> expected_path then
      raise exception 'Document storage path is server-managed';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_document_authz on public.documents;
create trigger trg_protect_document_authz
  before insert or update on public.documents
  for each row execute function public.protect_document_authz();
revoke execute on function public.protect_document_authz() from public, anon;
grant execute on function public.protect_document_authz() to authenticated, service_role;

drop policy if exists documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.has_workspace_permission(org_id, 'docs.view')));

drop policy if exists documents_insert on public.documents;
create policy documents_insert on public.documents for insert to authenticated
  with check (user_id = auth.uid()
              and ((org_id is null and public.has_workspace_permission(null, 'docs.upload'))
                   or (org_id is not null and public.has_workspace_permission(org_id, 'docs.upload'))));

drop policy if exists documents_update on public.documents;
create policy documents_update on public.documents for update to authenticated
  using ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'docs.upload'))
         or (org_id is not null
             and (public.has_workspace_permission(org_id, 'docs.upload')
                  or public.has_workspace_permission(org_id, 'compliance.manage'))))
  with check ((org_id is null and user_id = auth.uid()
          and public.has_workspace_permission(null, 'docs.upload'))
         or (org_id is not null
             and (public.has_workspace_permission(org_id, 'docs.upload')
                  or public.has_workspace_permission(org_id, 'compliance.manage'))));

drop policy if exists documents_delete on public.documents;
create policy documents_delete on public.documents for delete to authenticated
  using ((org_id is null and user_id = auth.uid())
         or (org_id is not null
             and (user_id = auth.uid()
                  or public.has_workspace_permission(org_id, 'compliance.manage'))));

create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null) and public.has_workspace_permission(null, 'docs.upload');
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid)
           and public.has_workspace_permission(substring(scope from 5)::uuid, 'docs.upload');
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_access(text) from public, anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;

-- ============ team membership, invites, and permission overrides ============
create or replace function public.handle_new_org()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('tb.internal_org_write', 'on', true);
  insert into public.org_members (org_id, user_id, role)
  values (new.id, new.created_by, 'owner'::public.org_role_t);
  perform set_config('tb.internal_profile_write', 'on', true);
  update public.profiles set account_type = 'business'::public.account_type_t where id = new.created_by;
  return new;
end;
$$;
revoke execute on function public.handle_new_org() from public, anon;
grant execute on function public.handle_new_org() to authenticated, service_role;

create or replace function public.accept_invite(_invite uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  select * into i from public.org_invites
   where id = _invite and accepted_at is null
     and lower(email) = lower(coalesce(auth.jwt() ->> 'email',''));
  if not found then raise exception 'invite not found'; end if;
  if exists (select 1 from public.org_members where org_id = i.org_id and user_id = auth.uid()) then
    raise exception 'You already belong to this organisation';
  end if;
  perform set_config('tb.internal_org_write', 'on', true);
  perform set_config('tb.internal_profile_write', 'on', true);
  insert into public.org_members (org_id, user_id, role, invited_by)
  values (i.org_id, auth.uid(), i.role, i.invited_by);
  update public.org_invites set accepted_at = now() where id = i.id;
  update public.profiles set account_type = 'business'::public.account_type_t where id = auth.uid();
end;
$$;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated, service_role;

create or replace function public.protect_org_membership_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;

  if tg_op = 'INSERT' then
    if current_setting('tb.internal_org_write', true) <> 'on' then
      raise exception 'Membership changes require an organisation invite';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if old.user_id <> auth.uid()
       and old.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
       and public.my_org_role(old.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
      raise exception 'Only owners and admins can manage privileged organisation roles';
    end if;
    if old.role = 'owner'::public.org_role_t then
      if public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
        raise exception 'Only owners can remove another owner';
      end if;
      if not exists (select 1 from public.org_members m
                     where m.org_id = old.org_id and m.user_id <> old.user_id
                       and m.role = 'owner'::public.org_role_t) then
        raise exception 'An organisation must retain at least one owner';
      end if;
    end if;
    return old;
  end if;

  if new.org_id is distinct from old.org_id
     or new.user_id is distinct from old.user_id
     or new.created_at is distinct from old.created_at then
    raise exception 'Membership identity fields are immutable';
  end if;

  if new.user_id = auth.uid()
     and new.role is distinct from old.role
     and public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
    raise exception 'You cannot change your own organisation role';
  end if;

  if (new.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
      or old.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t))
     and public.my_org_role(old.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
    raise exception 'Only owners and admins can manage privileged organisation roles';
  end if;

  if (new.role = 'owner'::public.org_role_t or old.role = 'owner'::public.org_role_t)
     and public.my_org_role(old.org_id) <> 'owner'::public.org_role_t then
    raise exception 'Only owners can change organisation ownership';
  end if;

  if old.role = 'owner'::public.org_role_t
     and new.role <> 'owner'::public.org_role_t
     and not exists (select 1 from public.org_members m
                     where m.org_id = old.org_id and m.user_id <> old.user_id
                       and m.role = 'owner'::public.org_role_t) then
    raise exception 'An organisation must retain at least one owner';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_org_membership_authz on public.org_members;
create trigger trg_protect_org_membership_authz
  before insert or update or delete on public.org_members
  for each row execute function public.protect_org_membership_authz();
revoke execute on function public.protect_org_membership_authz() from public, anon;
grant execute on function public.protect_org_membership_authz() to authenticated, service_role;

drop policy if exists members_insert on public.org_members;
create policy members_insert on public.org_members for insert to authenticated
  with check (public.is_org_admin(org_id));

drop policy if exists members_update on public.org_members;
create policy members_update on public.org_members for update to authenticated
  using (public.has_workspace_permission(org_id, 'team.manage'))
  with check (public.has_workspace_permission(org_id, 'team.manage'));

drop policy if exists members_delete on public.org_members;
create policy members_delete on public.org_members for delete to authenticated
  using (user_id = auth.uid() or public.has_workspace_permission(org_id, 'team.manage'));

create or replace function public.protect_org_invite_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;

  if tg_op = 'INSERT' then
    new.invited_by := auth.uid();
    if new.role = 'owner'::public.org_role_t
       and public.my_org_role(new.org_id) <> 'owner'::public.org_role_t then
      raise exception 'Only owners can invite another owner';
    end if;
    if new.role in ('admin'::public.org_role_t, 'vendor'::public.org_role_t)
       and public.my_org_role(new.org_id) not in ('owner'::public.org_role_t, 'admin'::public.org_role_t) then
      raise exception 'Only owners and admins can invite privileged organisation roles';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if current_setting('tb.internal_org_write', true) <> 'on' then
      raise exception 'Invites can only be accepted through the invite flow';
    end if;
    return new;
  end if;

  if old.accepted_at is not null then
    raise exception 'Accepted invites cannot be deleted';
  end if;
  return old;
end;
$$;
drop trigger if exists trg_protect_org_invite_authz on public.org_invites;
create trigger trg_protect_org_invite_authz
  before insert or update or delete on public.org_invites
  for each row execute function public.protect_org_invite_authz();
revoke execute on function public.protect_org_invite_authz() from public, anon;
grant execute on function public.protect_org_invite_authz() to authenticated, service_role;

drop policy if exists invites_org_admins on public.org_invites;
drop policy if exists invites_select on public.org_invites;
create policy invites_select on public.org_invites for select to authenticated
  using (public.has_workspace_permission(org_id, 'team.invite')
         or public.has_workspace_permission(org_id, 'team.manage'));
drop policy if exists invites_insert on public.org_invites;
create policy invites_insert on public.org_invites for insert to authenticated
  with check (public.has_workspace_permission(org_id, 'team.invite'));
drop policy if exists invites_delete on public.org_invites;
create policy invites_delete on public.org_invites for delete to authenticated
  using (accepted_at is null
         and (public.has_workspace_permission(org_id, 'team.invite')
              or public.has_workspace_permission(org_id, 'team.manage')));
-- No authenticated invite update policy: acceptance happens through accept_invite().

create or replace function public.protect_org_permission_override()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.role = 'owner'::public.org_role_t
     or new.permission like 'admin.%'
     or new.permission in ('tenderdata.manage','procure.manage') then
    raise exception 'Platform and owner permissions cannot be overridden';
  end if;
  if tg_op = 'UPDATE'
     and (new.org_id is distinct from old.org_id
          or new.role is distinct from old.role
          or new.permission is distinct from old.permission) then
    raise exception 'Permission override identity fields are immutable';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_org_permission_override on public.org_role_permissions;
create trigger trg_protect_org_permission_override
  before insert or update or delete on public.org_role_permissions
  for each row execute function public.protect_org_permission_override();
revoke execute on function public.protect_org_permission_override() from public, anon;
grant execute on function public.protect_org_permission_override() to authenticated, service_role;

drop policy if exists orp_write on public.org_role_permissions;
create policy orp_write on public.org_role_permissions for all to authenticated
  using (public.is_org_admin(org_id))
  with check (public.is_org_admin(org_id));

-- Notifications are system-created; users may only mark their own as read.
create or replace function public.protect_notification_authz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if new.id is distinct from old.id
     or new.user_id is distinct from old.user_id
     or new.type is distinct from old.type
     or new.title is distinct from old.title
     or new.body is distinct from old.body
     or new.link is distinct from old.link
     or new.created_at is distinct from old.created_at then
    raise exception 'Notification content is system-managed';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_protect_notification_authz on public.notifications;
create trigger trg_protect_notification_authz
  before update on public.notifications
  for each row execute function public.protect_notification_authz();
revoke execute on function public.protect_notification_authz() from public, anon;
grant execute on function public.protect_notification_authz() to authenticated, service_role;

alter table public.followed_tenders drop constraint if exists followed_tenders_kind_check;
alter table public.followed_tenders add constraint followed_tenders_kind_check
  check (kind in ('watchlist', 'favourite'));

-- ================================================================
-- 0015_managed_plan_and_storage_fixes.sql
-- ================================================================
-- Tender Bill App — managed-plan gate and follow-up workspace fixes
-- Run after 0014_workspace_rls_hardening.sql.

-- Managed bid engagements require the Platinum/managed plan. Organisation
-- requests are made by members with billing authority (owner/admin by default,
-- configurable through org_role_permissions).
create or replace function public.has_managed_workspace(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and p.subscription_tier = 'managed'
  ) or (
    _org is not null and exists (
      select 1 from public.organizations o
      where o.id = _org and o.is_active and o.subscription_tier = 'managed'
    )
  );
$$;
revoke execute on function public.has_managed_workspace(uuid) from public, anon;
grant execute on function public.has_managed_workspace(uuid) to authenticated, service_role;

create or replace function public.enforce_managed_request_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare monthly_count integer;
begin
  if auth.uid() is null
     or public.has_platform_permission('admin.users')
     or public.has_platform_permission('admin.support') then
    return new;
  end if;

  if new.status is distinct from 'requested'::public.managed_status_t
     or new.success_fee_pct is distinct from 3.00
     or new.platform_fee_pct is distinct from 3.00
     or new.assigned_consultant is not null
     or new.handled_by is not null
     or new.quote_notes is distinct from ''
     or new.consultant_notes is distinct from '' then
    raise exception 'Managed request workflow fields are platform-managed';
  end if;

  if not public.has_managed_workspace(new.org_id) then
    raise exception 'The managed bid service requires the Platinum plan';
  end if;
  if new.org_id is not null and not public.has_workspace_permission(new.org_id, 'org.billing') then
    raise exception 'Only members with billing authority can request managed work';
  end if;

  select count(*) into monthly_count
  from public.managed_requests r
  where r.created_at >= date_trunc('month', now())
    and r.status in ('requested','quoted','accepted','in_progress','submitted','awarded','unsuccessful')
    and ((new.org_id is not null and r.org_id = new.org_id)
         or (new.org_id is null and r.org_id is null and r.user_id = new.user_id));
  if monthly_count >= 4 then
    raise exception 'Monthly managed service limit reached';
  end if;
  return new;
end;
$$;
revoke execute on function public.enforce_managed_request_insert() from public, anon;
grant execute on function public.enforce_managed_request_insert() to authenticated, service_role;

-- API-key management is account/support administration, not a power of every
-- operational staff role. Owners/org admins retain normal workspace control.
drop policy if exists api_keys_select on public.api_keys;
create policy api_keys_select on public.api_keys for select to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

drop policy if exists api_keys_update on public.api_keys;
create policy api_keys_update on public.api_keys for update to authenticated
  using (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'))
  with check (user_id = auth.uid()
         or (org_id is not null and public.is_org_admin(org_id))
         or public.has_platform_permission('admin.users')
         or public.has_platform_permission('admin.support'));

-- Organisation profile edits follow org.profile.edit, not only org admin
-- membership. Privileged fields remain locked by protect_organization_authz.
drop policy if exists orgs_update on public.organizations;
create policy orgs_update on public.organizations for update to authenticated
  using (public.has_workspace_permission(id, 'org.profile.edit'))
  with check (public.has_workspace_permission(id, 'org.profile.edit'));

-- Storage reads and writes have different role requirements: paid viewers can
-- download documents, while only upload-capable roles can mutate objects.
create or replace function public.doc_storage_access(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null) and public.has_workspace_permission(null, 'docs.view');
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid)
           and public.has_workspace_permission(substring(scope from 5)::uuid, 'docs.view');
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_access(text) from public, anon;
grant execute on function public.doc_storage_access(text) to authenticated, service_role;

create or replace function public.doc_storage_write(object_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare scope text := split_part(object_name, '/', 1);
begin
  if scope = 'user-' || auth.uid()::text then
    return public.is_paid_workspace(null) and public.has_workspace_permission(null, 'docs.upload');
  end if;
  if scope ~ '^org-[0-9a-fA-F-]{36}$' then
    return public.is_org_member(substring(scope from 5)::uuid)
           and public.is_paid_workspace(substring(scope from 5)::uuid)
           and public.has_workspace_permission(substring(scope from 5)::uuid, 'docs.upload');
  end if;
  return false;
exception when others then
  return false;
end;
$$;
revoke execute on function public.doc_storage_write(text) from public, anon;
grant execute on function public.doc_storage_write(text) to authenticated, service_role;

drop policy if exists docs_objects_insert on storage.objects;
create policy docs_objects_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.doc_storage_write(name));
drop policy if exists docs_objects_update on storage.objects;
create policy docs_objects_update on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.doc_storage_write(name))
  with check (bucket_id = 'documents' and public.doc_storage_write(name));
drop policy if exists docs_objects_delete on storage.objects;
create policy docs_objects_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.doc_storage_write(name));

-- ================================================================
-- 0016_hero_banners.sql
-- ================================================================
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

-- ================================================================
-- 0017_user_devices.sql
-- ================================================================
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

-- ================================================================
-- 0018_service_agreements.sql
-- ================================================================
-- Tender Bill App — digitally signed service agreements
-- Run after 0017_user_devices.sql.
--
-- Records the client's clickwrap acceptance of the Managed Services & Success
-- Fee Agreement. Each row is legal evidence: the full terms text that was
-- displayed, its SHA-256 digest, the typed signature, signatory capacity,
-- consent flags, IP address, user agent and server timestamp.
--
-- The table is evidence-grade: rows can never be updated or deleted, and all
-- access flows exclusively through backend service-role routes.

create table if not exists public.service_agreements (
  id uuid primary key default gen_random_uuid(),
  managed_request_id uuid,
  org_id uuid,
  user_id uuid not null references auth.users(id) on delete cascade,
  agreement_kind text not null check (agreement_kind in ('master', 'engagement')),
  agreement_version text not null check (btrim(agreement_version) <> ''),
  terms_snapshot text not null check (btrim(terms_snapshot) <> ''),
  terms_sha256 text not null check (terms_sha256 ~ '^[0-9a-f]{64}$'),
  signer_name text not null check (char_length(btrim(signer_name)) between 3 and 160),
  signer_email text not null check (char_length(btrim(signer_email)) between 5 and 254),
  signer_capacity text not null default '' check (char_length(signer_capacity) <= 160),
  confirm_read boolean not null,
  confirm_fee boolean not null,
  confirm_authority boolean not null,
  ip_address text not null default '' check (char_length(ip_address) <= 64),
  user_agent text not null default '' check (char_length(user_agent) <= 500),
  accepted_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((agreement_kind = 'master') = (managed_request_id is null))
);

-- Foreign keys are added only when the referenced tables already exist, so
-- this migration also runs on a project where earlier migrations were skipped.
do $$
begin
  if to_regclass('public.managed_requests') is not null then
    alter table public.service_agreements drop constraint if exists service_agreements_request_fkey;
    alter table public.service_agreements
      add constraint service_agreements_request_fkey
      foreign key (managed_request_id) references public.managed_requests(id) on delete restrict;
  end if;
  if to_regclass('public.organizations') is not null then
    alter table public.service_agreements drop constraint if exists service_agreements_org_fkey;
    alter table public.service_agreements
      add constraint service_agreements_org_fkey
      foreign key (org_id) references public.organizations(id) on delete cascade;
  end if;
end $$;

comment on table public.service_agreements is
  'Immutable clickwrap acceptance records for fee-bearing agreements (Platinum managed service). Backend service-role access only.';
comment on column public.service_agreements.terms_snapshot is
  'Verbatim agreement text presented to and accepted by the signer. Stored so the terms can never be disputed as changed later.';
comment on column public.service_agreements.terms_sha256 is
  'SHA-256 hex digest of terms_snapshot — proves integrity of the stored terms.';
comment on column public.service_agreements.ip_address is
  'Client IP captured server-side at acceptance time (evidence).';

create index if not exists service_agreements_request_idx
  on public.service_agreements (managed_request_id)
  where managed_request_id is not null;
create index if not exists service_agreements_org_idx
  on public.service_agreements (org_id)
  where org_id is not null;
create index if not exists service_agreements_user_idx
  on public.service_agreements (user_id, accepted_at desc);

alter table public.service_agreements enable row level security;
alter table public.service_agreements force row level security;
revoke all on public.service_agreements from public, anon, authenticated, service_role;
grant select, insert on public.service_agreements to service_role;

-- Evidence immutability: no role — including service_role — may change or
-- remove an acceptance record. Corrections happen by signing a newer version,
-- never by editing history.
create or replace function public.service_agreements_immutable()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Service agreement records are immutable evidence and cannot be modified or deleted';
end;
$$;
revoke execute on function public.service_agreements_immutable() from public, anon;
grant execute on function public.service_agreements_immutable() to service_role;

drop trigger if exists trg_service_agreements_immutable on public.service_agreements;
create trigger trg_service_agreements_immutable
  before update or delete on public.service_agreements
  for each row execute function public.service_agreements_immutable();

-- ================================================================
-- 0019_org_collaboration.sql
-- ================================================================
-- Tender Bill App — organisation collaboration (team chat + integrations)
-- Run after 0018_service_agreements.sql.
--
-- Enterprise extras: org workspaces get a WhatsApp-style group chat and
-- outbound webhook integrations (Slack / Teams / Discord / generic) that can
-- relay workspace events into the tools the organisation already uses.
--
-- Both tables are backend-only: forced RLS with no policies, and all access
-- flows through service-role API routes that enforce org membership, plan and
-- permission checks in code (deny-by-default posture).

create table if not exists public.org_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

comment on table public.org_messages is
  'Organisation group-chat messages (Enterprise collaboration). Backend service-role access only; membership enforced in API routes.';
comment on column public.org_messages.body is
  'Plain-text message body. Links to tenders/bids render as rich cards client-side.';

create index if not exists org_messages_org_idx
  on public.org_messages (org_id, created_at desc);

alter table public.org_messages enable row level security;
alter table public.org_messages force row level security;
revoke all on public.org_messages from public, anon, authenticated, service_role;
grant select, insert, delete on public.org_messages to service_role;

create table if not exists public.org_integrations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('slack', 'teams', 'discord', 'webhook')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  webhook_url text not null check (webhook_url ~ '^https://' and char_length(webhook_url) <= 500),
  relay_messages boolean not null default true,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.org_integrations is
  'Outbound webhook integrations per organisation (Slack / Teams / Discord / generic). webhook_url is a secret — service-role access only, never returned to clients.';
comment on column public.org_integrations.relay_messages is
  'When true, new org chat messages are relayed to this webhook.';

create index if not exists org_integrations_org_idx
  on public.org_integrations (org_id)
  where is_active;

alter table public.org_integrations enable row level security;
alter table public.org_integrations force row level security;
revoke all on public.org_integrations from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.org_integrations to service_role;
