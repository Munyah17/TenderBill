import { NextResponse } from 'next/server'
import { cache, ensureScheduled, startScan } from '@/lib/egp'

export const dynamic = 'force-dynamic'

// External scheduler endpoint (Vercel cron, cron-job.org, GitHub Actions…).
// Point a scheduler here every 48 hours (or more often — scans only run when
// the cached list is stale or this is called with force). Authorisation:
//   GET/POST /api/cron/sync?secret=$SYNC_SECRET
//   or header  Authorization: Bearer $SYNC_SECRET
function run(request: Request) {
  ensureScheduled()
  const secret = process.env.SYNC_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'SYNC_SECRET is not configured' }, { status: 503 })
  }
  const token =
    new URL(request.url).searchParams.get('secret') ??
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    ''
  if (token !== secret) {
    return NextResponse.json({ error: 'Invalid sync secret' }, { status: 401 })
  }
  const scan = startScan(true)
  return NextResponse.json({ scan, fetchedAt: cache.fetchedAt })
}

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}
