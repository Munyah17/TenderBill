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
