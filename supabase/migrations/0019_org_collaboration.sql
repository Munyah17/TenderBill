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
