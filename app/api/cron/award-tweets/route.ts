import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isTwitterConfigured } from '@/lib/twitter'
import { runAwardTweets } from '@/lib/award-tweets'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Daily morning cron (vercel.json): posts each new eGP award notice to X.
// Behaviour is tunable live via award_tweet_settings (admin control room).
// Same shared-secret auth as /api/cron/sync.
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
  if (!isTwitterConfigured()) {
    return NextResponse.json({ error: 'TWITTER_* env vars are not configured' }, { status: 503 })
  }
  const client = createAdminClient()
  if (!client) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 })
  }

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '')
  const result = await runAwardTweets(client, appUrl, 'cron')
  return NextResponse.json(result)
}

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}
