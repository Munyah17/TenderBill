-- Award-notice enrichment + tweet tracking for the daily X auto-post cron.
-- contract_amount is scraped lazily from each award-notice detail page;
-- tweeted_at marks notices already posted so they never repeat.

alter table public.tender_awards
  add column if not exists contract_amount text not null default '',
  add column if not exists details_fetched boolean not null default false,
  add column if not exists tweeted_at timestamptz,
  add column if not exists tweet_error text;

create index if not exists tender_awards_untweeted_idx
  on public.tender_awards (first_seen)
  where tweeted_at is null;
