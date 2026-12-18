import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { directSummary, type DirectTender } from '@/lib/direct'
import { cache, ensureScheduled, LIST_TTL, startScan } from '@/lib/egp'
import { hasPermission } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { isSupabaseConfigured } from '@/lib/supabase/server'
import type { TenderSummary } from '@/lib/types'
import { api, ApiError } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

// Published vendor listings are merged into the tender feed so eGP and direct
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

export async function GET() {
  ensureScheduled()
  const tenders = [...cache.tenders]
  const seen = new Set(tenders.map((t) => t.id))
  for (const t of await fetchDirectSummaries()) {
    if (!seen.has(t.id)) tenders.push(t)
  }
  return NextResponse.json({
    tenders,
    fetchedAt: cache.fetchedAt,
    listTtl: LIST_TTL,
    scan: cache.scan,
  })
}

export const POST = api(async (req: Request) => {
  ensureScheduled()
  let force = false
  try {
    const body = await req.json()
    force = body?.refresh === true
  } catch {
    // empty body is fine
  }
  if (isSupabaseConfigured()) {
    const result = await requireAuth()
    if (!result.ok) return result.response
    if (force && !hasPermission(result.ctx, 'admin.sync') && !hasPermission(result.ctx, 'tenderdata.manage')) {
      throw new ApiError(403, 'Only authorised platform staff can force a sync')
    }
  }
  const scan = startScan(force)
  return NextResponse.json({ scan })
})
