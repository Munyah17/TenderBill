import 'server-only'

import { directSummary, type DirectTender } from '@/lib/direct'
import { cache, ensureScheduled, LIST_TTL, startScan } from '@/lib/egp'
import { createAdminClient } from '@/lib/supabase/admin'
import type { TenderSummary } from '@/lib/types'

// Published private listings are merged into the tender feed so eGP and direct
// tenders appear side by side. Failures here must never break the eGP feed.
async function fetchDirectSummaries(): Promise<TenderSummary[]> {
  try {
    const client = createAdminClient()
    if (!client) return []
    const { data, error } = await client.from('direct_tenders')
      .select('*')
      .eq('status', 'published')
      .order('closing_ts', { ascending: true, nullsFirst: false })
      .limit(500)
    if (error || !data) return []
    return (data as DirectTender[]).map(directSummary)
  } catch {
    return []
  }
}

export async function tenderFeed() {
  ensureScheduled()
  startScan()
  const tenders = [...cache.tenders]
  const seen = new Set(tenders.map((t) => t.id))
  for (const tender of await fetchDirectSummaries()) {
    if (!seen.has(tender.id)) tenders.push(tender)
  }
  return { tenders, fetchedAt: cache.fetchedAt, listTtl: LIST_TTL, scan: cache.scan }
}
