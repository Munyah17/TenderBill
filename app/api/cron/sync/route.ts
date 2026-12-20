import { NextResponse } from 'next/server'
import { cache, scanNow } from '@/lib/egp'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// External scheduler endpoint (Vercel cron, cron-job.org, GitHub Actions…).
// Authorisation: ?secret=$SYNC_SECRET, or Authorization: Bearer $CRON_SECRET.
async function run(request: Request) {
  const secret = process.env.SYNC_SECRET ?? process.env.CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'Sync secret is not configured' }, { status: 503 })
  }
  const token =
    new URL(request.url).searchParams.get('secret') ??
    request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    ''
  if (token !== secret) {
    return NextResponse.json({ error: 'Invalid sync secret' }, { status: 401 })
  }
  const scan = await scanNow(true)
  return NextResponse.json({ scan, fetchedAt: cache.fetchedAt })
}

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}
