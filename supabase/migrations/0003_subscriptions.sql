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
