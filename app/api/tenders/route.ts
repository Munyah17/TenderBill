import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { ensureScheduled, startScan } from '@/lib/egp'
import { hasPermission } from '@/lib/permissions'
import { tenderFeed } from '@/lib/server-tenders'
import { isSupabaseConfigured } from '@/lib/supabase/server'
import { api, ApiError } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { tenders, fetchedAt, listTtl, scan } = await tenderFeed()
  return NextResponse.json({ tenders, fetchedAt, listTtl, scan })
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
