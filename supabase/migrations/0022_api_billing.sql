-- Tender Bill App — usage-based API billing (pre-funded wallet)
-- Run after 0021_analytics.sql.
--
-- API keys (api_keys) already gate /api/v1. This adds a metered wallet per
-- workspace (personal or organisation): every billable v1 call debits the
-- wallet atomically, and top-ups flow through the existing Stripe/Paynow
-- checkout + webhooks with purpose 'api_topup'.
--
-- All tables are backend-only: forced RLS, no client policies, service_role
-- access only. The debit/credit RPCs do the wallet upsert + balance math
-- inside one security-definer transaction so concurrent calls can't
-- overdraw.

-- Payments now also fund API wallets.
alter table public.payments drop constraint if exists payments_purpose_check;
alter table public.payments add constraint payments_purpose_check
  check (purpose in ('pro', 'enterprise', 'api_topup'));

create table if not exists public.api_wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid references public.organizations(id) on delete cascade,
  balance_usd numeric(12,2) not null default 0 check (balance_usd >= 0),
  lifetime_credited numeric(12,2) not null default 0,
  lifetime_debited numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.api_wallets is
  'Pre-funded API credit balance per workspace. One wallet per personal workspace (org_id null) or per organisation. Service-role access only.';

-- A workspace is identified by (user, org): org keys share the org wallet,
-- personal keys use the user's own wallet.
create unique index if not exists api_wallets_personal_idx
  on public.api_wallets (user_id) where org_id is null;
create unique index if not exists api_wallets_org_idx
  on public.api_wallets (org_id) where org_id is not null;

alter table public.api_wallets enable row level security;
alter table public.api_wallets force row level security;
revoke all on public.api_wallets from public, anon, authenticated, service_role;
grant select, insert, update on public.api_wallets to service_role;

create table if not exists public.api_wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.api_wallets(id) on delete cascade,
  kind text not null check (kind in ('trial', 'topup', 'debit', 'adjustment')),
  amount_usd numeric(12,2) not null check (amount_usd > 0),
  balance_after numeric(12,2) not null,
  endpoint text not null default '' check (char_length(endpoint) <= 200),
  api_key_id uuid references public.api_keys(id) on delete set null,
  reference text not null default '' check (char_length(reference) <= 200),
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);

comment on table public.api_wallet_ledger is
  'Append-only API wallet ledger: trial grants, top-ups and per-call debits. Service-role access only.';

create index if not exists api_wallet_ledger_wallet_idx
  on public.api_wallet_ledger (wallet_id, created_at desc);
create index if not exists api_wallet_ledger_reference_idx
  on public.api_wallet_ledger (reference) where reference <> '';

alter table public.api_wallet_ledger enable row level security;
alter table public.api_wallet_ledger force row level security;
revoke all on public.api_wallet_ledger from public, anon, authenticated, service_role;
grant select, insert on public.api_wallet_ledger to service_role;

-- Resolves (creating if needed) the wallet for a workspace. New wallets start
-- with the free trial credit so developers can test before paying.
create or replace function public.api_wallet_ensure(p_user uuid, p_org uuid, p_trial numeric)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet uuid;
begin
  insert into public.api_wallets (user_id, org_id, balance_usd, lifetime_credited)
  values (p_user, p_org, p_trial, p_trial)
  on conflict do nothing
  returning id into v_wallet;

  if v_wallet is not null then
    insert into public.api_wallet_ledger (wallet_id, kind, amount_usd, balance_after)
    values (v_wallet, 'trial', p_trial, p_trial);
    return v_wallet;
  end if;

  select id into v_wallet from public.api_wallets
  where user_id = p_user and org_id is not distinct from p_org;
  return v_wallet;
end;
$$;

-- Atomic per-call debit. Creates the wallet on first use, grants the trial
-- credit, then conditionally subtracts — raises 'insufficient_funds' when the
-- balance can't cover the call. Returns the new balance.
create or replace function public.api_wallet_debit(
  p_user uuid, p_org uuid, p_key uuid, p_endpoint text, p_cost numeric, p_trial numeric
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet uuid;
  v_balance numeric;
begin
  if p_cost <= 0 then
    return null; -- free endpoint: nothing to debit
  end if;

  v_wallet := public.api_wallet_ensure(p_user, p_org, p_trial);

  update public.api_wallets
  set balance_usd = balance_usd - p_cost,
      lifetime_debited = lifetime_debited + p_cost,
      updated_at = now()
  where id = v_wallet and balance_usd >= p_cost
  returning balance_usd into v_balance;

  if v_balance is null then
    raise exception 'insufficient_funds' using errcode = 'P0402';
  end if;

  insert into public.api_wallet_ledger (wallet_id, kind, amount_usd, balance_after, endpoint, api_key_id)
  values (v_wallet, 'debit', p_cost, v_balance, p_endpoint, p_key);
  return v_balance;
end;
$$;

-- Credits a paid top-up. Idempotent per reference: a duplicate webhook for
-- the same payment reference returns the current balance without crediting
-- twice.
create or replace function public.api_wallet_credit(
  p_user uuid, p_org uuid, p_amount numeric, p_reference text, p_kind text, p_meta jsonb
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wallet uuid;
  v_balance numeric;
begin
  v_wallet := public.api_wallet_ensure(p_user, p_org, 0);

  if p_reference <> '' and exists (
    select 1 from public.api_wallet_ledger
    where wallet_id = v_wallet and reference = p_reference
  ) then
    select balance_usd into v_balance from public.api_wallets where id = v_wallet;
    return v_balance; -- already credited
  end if;

  update public.api_wallets
  set balance_usd = balance_usd + p_amount,
      lifetime_credited = lifetime_credited + p_amount,
      updated_at = now()
  where id = v_wallet
  returning balance_usd into v_balance;

  insert into public.api_wallet_ledger (wallet_id, kind, amount_usd, balance_after, reference, meta)
  values (v_wallet, p_kind, p_amount, v_balance, p_reference, coalesce(p_meta, '{}'));
  return v_balance;
end;
$$;

revoke execute on function public.api_wallet_ensure(uuid, uuid, numeric) from public, anon, authenticated;
revoke execute on function public.api_wallet_debit(uuid, uuid, uuid, text, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.api_wallet_credit(uuid, uuid, numeric, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.api_wallet_ensure(uuid, uuid, numeric) to service_role;
grant execute on function public.api_wallet_debit(uuid, uuid, uuid, text, numeric, numeric) to service_role;
grant execute on function public.api_wallet_credit(uuid, uuid, numeric, text, text, jsonb) to service_role;
