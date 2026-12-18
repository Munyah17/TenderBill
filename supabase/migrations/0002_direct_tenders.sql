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
