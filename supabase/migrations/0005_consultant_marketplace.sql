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
