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
