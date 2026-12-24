-- Tender Bill App — manual/offline payment records
-- Run after 0022_api_billing.sql.
--
-- Super admins record cash and bank-transfer API top-ups directly: a 'manual'
-- provider marks the payment as collected outside Stripe/Paynow while keeping
-- the same payments-table bookkeeping (status 'paid', amount, reference).

alter table public.payments drop constraint if exists payments_provider_check;
alter table public.payments add constraint payments_provider_check
  check (provider in ('stripe', 'paynow', 'manual'));
