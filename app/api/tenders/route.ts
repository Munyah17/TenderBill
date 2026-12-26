import { NextResponse } from 'next/server'
import { getAuthContext, requireAuth } from '@/lib/auth'
import { ensureScheduled, scanNow } from '@/lib/egp'
import { hasPermission, isPro } from '@/lib/permissions'
import { tenderFeed } from '@/lib/server-tenders'
import { isSupabaseConfigured } from '@/lib/supabase/server'
import { api, ApiError } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

export async function GET(req: Request) {
  const metaOnly = new URL(req.url).searchParams.get('meta') === '1'
  const { auth } = await getAuthContext()
  const directVisibility = !auth.user ? 'none' : isPro(auth) ? 'full' : 'redacted'
  const { tenders, fetchedAt, listTtl, scan } = await tenderFeed(metaOnly, directVisibility)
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
  if (force && isSupabaseConfigured()) {
    const result = await requireAuth()
    if (!result.ok) return result.response
    if (!hasPermission(result.ctx, 'admin.sync') && !hasPermission(result.ctx, 'tenderdata.manage')) {
      throw new ApiError(403, 'Only authorised platform staff can force a sync')
    }
  }
  const scan = await scanNow(force)
  return NextResponse.json({ scan })
})
