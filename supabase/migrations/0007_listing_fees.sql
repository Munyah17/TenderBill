-- Tender Bill App — publishing fee for private tender listings
-- Run after 0006_document_files.sql.
-- Publishing a private listing is free for paid (Pro/Managed) workspaces.
-- Free-tier organisations pay a once-off US$20 publishing fee per listing:
-- their submission is held in `awaiting_payment` until platform staff confirm
-- payment, then it enters the normal officer review queue as `pending`.

alter table public.direct_tenders drop constraint direct_tenders_status_check;
alter table public.direct_tenders add constraint direct_tenders_status_check
  check (status in ('pending', 'awaiting_payment', 'published', 'rejected', 'closed'));

alter table public.direct_tenders
  add column if not exists publish_fee_usd numeric(8,2) not null default 0,
  add column if not exists fee_paid boolean not null default false;

-- Existing and paid-tier listings carry no fee obligation
update public.direct_tenders set fee_paid = true where publish_fee_usd = 0;
