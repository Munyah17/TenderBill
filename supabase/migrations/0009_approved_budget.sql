-- 0009: approved contract budget on synced tenders
-- eGP publishes "Approved Budget of the Contract" on some tender detail pages;
-- keep it so it survives restarts and can feed lists/analytics.

alter table public.tenders
  add column if not exists approved_budget text;
