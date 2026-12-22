-- Tenderpreneur — payment records for Stripe & Paynow checkouts
-- Run after 0019_org_collaboration.sql.
-- Tracks every checkout initiated from the upgrade flow. Gateway webhooks mark
-- rows paid and activate the plan; RLS is enabled with no policies so only the
-- service role (API routes + webhooks) can read or write this table.

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('stripe', 'paynow')),
  purpose text not null check (purpose in ('pro', 'enterprise')),
  amount_usd numeric(10,2) not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'refunded', 'cancelled')),
  reference text not null,          -- stripe checkout session id or paynow reference
  provider_ref text,                -- stripe subscription/customer id or paynow poll url
  seats int,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists payments_reference_key on public.payments(reference);
create index if not exists payments_user_idx on public.payments(user_id);
create index if not exists payments_provider_ref_idx on public.payments(provider_ref) where provider_ref is not null;

alter table public.payments enable row level security;

-- Track when a paid plan lapses (Paynow once-off payments grant 31 days;
-- Stripe renewals push this forward on each invoice.paid).
alter table public.profiles add column if not exists subscription_expires_at timestamptz;
alter table public.organizations add column if not exists subscription_expires_at timestamptz;
