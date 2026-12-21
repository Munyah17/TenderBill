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
