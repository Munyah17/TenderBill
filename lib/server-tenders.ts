import 'server-only'

import { directSummary, redactDirect, type DirectTender } from '@/lib/direct'
import { cache, ensureScheduled, LIST_TTL, startScan } from '@/lib/egp'
import { createAdminClient } from '@/lib/supabase/admin'
import type { AwardNotice, ScanState, TenderSummary } from '@/lib/types'

interface TenderRow {
  id: string
  control_number: string | null
  title: string | null
  category_codes: string[] | null
  category_names: string[] | null
  procuring_entity: string | null
  scope: string | null
  publish_date: string | null
  closing_date: string | null
  closing_ts: string | null
  priority_categories: string[] | null
  approved_budget: string | null
  last_seen: string | null
}

interface AwardRow {
  notice_id: number
  tender_id: string
  title: string | null
  awardee: string | null
  award_date: string | null
  source_url: string | null
}

interface SyncRunRow {
  status: string
  started_at: string | null
  finished_at: string | null
  pages_total: number | null
  pages_done: number | null
  tenders_found: number | null
  error: string | null
}

function awardNotice(row: AwardRow): AwardNotice {
  return {
    noticeId: String(row.notice_id),
    tenderId: row.tender_id,
    title: row.title ?? '',
    awardee: row.awardee ?? '',
    awardDate: row.award_date ?? '',
    sourceUrl: row.source_url ?? '',
  }
}

function dbSummary(row: TenderRow, awards: Map<string, AwardNotice>): TenderSummary {
  const categories = row.priority_categories ?? []
  return {
    id: row.id,
    controlNumber: row.control_number ?? '',
    title: row.title ?? '',
    categoryCodes: row.category_codes ?? [],
    categoryNames: row.category_names ?? [],
    procuringEntity: row.procuring_entity ?? '',
    scope: row.scope ?? '',
    publishDate: row.publish_date ?? '',
    closingDate: row.closing_date ?? '',
    closingTs: row.closing_ts ? Date.parse(row.closing_ts) : null,
    priorityCategories: categories,
    isPriority: categories.length > 0,
    source: 'egp',
    approvedBudget: row.approved_budget ?? undefined,
    award: awards.get(row.id),
  }
}

function persistedScan(row: SyncRunRow | null): ScanState | null {
  if (!row) return null
  const staleRunning = row.status === 'running' && row.started_at
    ? Date.now() - Date.parse(row.started_at) > 10 * 60 * 1000
    : false
  return {
    status: staleRunning ? 'error' : row.status === 'running' ? 'scanning' : row.status === 'done' ? 'done' : 'error',
    pagesDone: row.pages_done ?? 0,
    pagesTotal: row.pages_total ?? 0,
    tendersFound: row.tenders_found ?? 0,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    error: staleRunning ? 'The eGP sync did not complete on the server' : row.error,
  }
}

// Serverless responses cannot rely on an in-memory scrape finishing after the
// request returns. The cron sync persists eGP rows here; the public feed reads
// this table first on Vercel and falls back to memory in local development.
async function fetchPersistedEgp(): Promise<{ tenders: TenderSummary[]; fetchedAt: number | null; scan: ScanState | null }> {
  try {
    const client = createAdminClient()
    if (!client) return { tenders: [], fetchedAt: null, scan: null }
    const [tendersResult, awardsResult, runResult] = await Promise.all([
      client.from('tenders')
        .select('id,control_number,title,category_codes,category_names,procuring_entity,scope,publish_date,closing_date,closing_ts,priority_categories,approved_budget,last_seen')
        .eq('source_available', true)
        .order('closing_ts', { ascending: true, nullsFirst: false })
        .limit(1500),
      client.from('tender_awards')
        .select('notice_id,tender_id,title,awardee,award_date,source_url')
        .order('notice_id', { ascending: false })
        .limit(1000),
      client.from('sync_runs')
        .select('status,started_at,finished_at,pages_total,pages_done,tenders_found,error')
        .order('started_at', { ascending: false })
        .limit(1),
    ])
    if (tendersResult.error || !tendersResult.data) return { tenders: [], fetchedAt: null, scan: persistedScan(runResult.data?.[0] ?? null) }

    const awards = new Map((awardsResult.data ?? []).map((row) => [row.tender_id, awardNotice(row)]))
    const rows = tendersResult.data as TenderRow[]
    const fetchedAt = rows.reduce<number | null>((latest, row) => {
      const at = row.last_seen ? Date.parse(row.last_seen) : Number.NaN
      return Number.isFinite(at) && (!latest || at > latest) ? at : latest
    }, null)
    return {
      tenders: rows.map((row) => dbSummary(row, awards)),
      fetchedAt,
      scan: persistedScan(runResult.data?.[0] ?? null),
    }
  } catch {
    return { tenders: [], fetchedAt: null, scan: null }
  }
}

// Published private listings are merged into the tender feed so eGP and direct
// tenders appear side by side. Failures here must never break the eGP feed.
async function fetchDirectSummaries(redact = false): Promise<TenderSummary[]> {
  try {
    const client = createAdminClient()
    if (!client) return []
    const { data, error } = await client.from('direct_tenders')
      .select('*')
      .eq('status', 'published')
      .order('closing_ts', { ascending: true, nullsFirst: false })
      .limit(500)
    if (error || !data) return []
    return (data as DirectTender[]).map((row) => directSummary(redact ? redactDirect(row) : row))
  } catch {
    return []
  }
}

// Poll clients only need the scan status + freshness marker — skipping the
// 1500-row tender select keeps progress polls cheap on serverless.
async function fetchPersistedMeta(): Promise<{ fetchedAt: number | null; scan: ScanState | null }> {
  try {
    const client = createAdminClient()
    if (!client) return { fetchedAt: null, scan: null }
    const { data } = await client.from('sync_runs')
      .select('status,started_at,finished_at,pages_total,pages_done,tenders_found,error')
      .order('started_at', { ascending: false })
      .limit(1)
    const run = data?.[0] ?? null
    return {
      fetchedAt: run?.finished_at ? Date.parse(run.finished_at) : null,
      scan: persistedScan(run),
    }
  } catch {
    return { fetchedAt: null, scan: null }
  }
}

export type DirectVisibility = 'none' | 'redacted' | 'full'

export async function tenderFeed(metaOnly = false, directVisibility: DirectVisibility = 'full') {
  ensureScheduled()
  if (!process.env.VERCEL) startScan()

  if (metaOnly) {
    const meta = await fetchPersistedMeta()
    return {
      tenders: [],
      fetchedAt: meta.fetchedAt ?? cache.fetchedAt,
      listTtl: LIST_TTL,
      scan: meta.scan ?? cache.scan,
    }
  }

  const [persisted, directTenders] = await Promise.all([
    fetchPersistedEgp(),
    // Private listings: Pro+ callers get full detail, signed-in free accounts
    // see them with the posting organisation redacted, anonymous get eGP only.
    directVisibility === 'none' ? Promise.resolve([] as TenderSummary[]) : fetchDirectSummaries(directVisibility === 'redacted'),
  ])
  const usePersisted = persisted.tenders.length > 0 &&
    (!cache.fetchedAt || (persisted.fetchedAt ?? 0) >= cache.fetchedAt)
  const tenders = usePersisted ? persisted.tenders : [...cache.tenders]
  const seen = new Set(tenders.map((t) => t.id))
  for (const tender of directTenders) {
    if (!seen.has(tender.id)) tenders.push(tender)
  }
  return {
    tenders,
    fetchedAt: persisted.fetchedAt ?? cache.fetchedAt,
    listTtl: LIST_TTL,
    scan: persisted.scan ?? cache.scan,
  }
}

export interface LandingStats {
  openTenders: number
  entities: number
}

// Read-only counts for the public landing proof strip. Unlike tenderFeed this
// never schedules or starts a scan, so it is safe inside the revalidated
// homepage render.
export async function landingStats(): Promise<LandingStats | null> {
  try {
    const client = createAdminClient()
    if (!client) return null
    const { data, error } = await client.from('tenders')
      .select('procuring_entity,closing_ts')
      .eq('source_available', true)
      .limit(2000)
    if (error || !data) return null
    const now = new Date().toISOString()
    const open = data.filter((row) => !row.closing_ts || row.closing_ts > now)
    return {
      openTenders: open.length,
      entities: new Set(open.map((row) => row.procuring_entity).filter(Boolean)).size,
    }
  } catch {
    return null
  }
}
