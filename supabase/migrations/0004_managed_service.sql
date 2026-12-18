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
