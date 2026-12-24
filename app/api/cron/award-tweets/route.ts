import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getAwardNoticeDetails } from '@/lib/egp'
import { isTwitterConfigured, postTweet } from '@/lib/twitter'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

// Daily morning cron (vercel.json): posts each new eGP award notice to X.
// Same shared-secret auth as /api/cron/sync. Safe to re-run — tweeted_at
// marks posted rows, and X duplicate-post rejections are recorded in
// tweet_error so a failed run doesn't double-post.
const MAX_PER_RUN = 15

type AwardRow = {
  notice_id: number
  tender_id: string
  title: string
  awardee: string
  award_date: string
  source_url: string
  contract_amount: string
  details_fetched: boolean
}

function siteUrl(request: Request): string {
  return (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '')
}

// X allows 280 chars — a URL counts as ~23. Keep the tweet compact and
// truncate the title first if it overflows.
function composeTweet(a: AwardRow, entity: string, appUrl: string): string {
  const tenderUrl = `${appUrl}/tenders/${a.tender_id}?utm_source=twitter&utm_medium=social&utm_campaign=award_posts`
  const lines = [
    `🏆 Tender Awarded 🇿🇼`,
    ``,
    `${a.title || 'Untitled tender'}`,
    `🏛️ ${entity || 'Procuring entity on eGP'}`,
    `✅ ${a.awardee || 'See notice'}`,
    a.contract_amount ? `💰 ${a.contract_amount}` : null,
    ``,
    tenderUrl,
  ].filter((l) => l !== null)
  const text = lines.join('\n')
  if (text.length <= 280) return text
  const overflow = text.length - 280 + 1
  lines[2] = `${lines[2]!.slice(0, Math.max(20, lines[2]!.length - overflow))}…`
  return lines.join('\n')
}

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

  // Only recent awards — without this the first run would drip out the
  // entire historical backlog forever. 72h covers one missed morning.
  const since = new Date(Date.now() - 72 * 3_600_000).toISOString()
  const { data: awards, error } = await client
    .from('tender_awards')
    .select('notice_id, tender_id, title, awardee, award_date, source_url, contract_amount, details_fetched')
    .is('tweeted_at', null)
    .gte('first_seen', since)
    .order('notice_id', { ascending: false })
    .limit(MAX_PER_RUN)
  if (error) {
    return NextResponse.json({ error: 'Could not load awards' }, { status: 500 })
  }
  if (!awards?.length) {
    return NextResponse.json({ posted: 0, message: 'No new awards to post' })
  }

  // Entity names live on the linked tender rows — one query for all.
  const tenderIds = [...new Set(awards.map((a) => a.tender_id))]
  const { data: tenderRows } = await client.from('tenders').select('id, procuring_entity').in('id', tenderIds)
  const entities = new Map((tenderRows ?? []).map((t) => [t.id as string, t.procuring_entity as string]))

  const appUrl = siteUrl(request)
  const results: { notice_id: number; ok: boolean; error?: string }[] = []

  for (const award of awards as AwardRow[]) {
    // Enrich contract amount lazily — one detail-page fetch per notice, once.
    if (!award.details_fetched) {
      try {
        const details = await getAwardNoticeDetails(String(award.notice_id))
        award.contract_amount = details.contractAmount
        award.details_fetched = true
        if (!entities.get(award.tender_id) && details.procuringEntity) {
          entities.set(award.tender_id, details.procuringEntity)
        }
        await client
          .from('tender_awards')
          .update({ contract_amount: details.contractAmount, details_fetched: true })
          .eq('notice_id', award.notice_id)
      } catch {
        // Detail page unreachable — still post without the amount.
      }
    }

    const text = composeTweet(award, entities.get(award.tender_id) ?? '', appUrl)
    const result = await postTweet(text)
    if (result.ok) {
      await client.from('tender_awards').update({ tweeted_at: new Date().toISOString() }).eq('notice_id', award.notice_id)
      results.push({ notice_id: award.notice_id, ok: true })
    } else {
      // X rejects duplicate-content posts — mark them done so a retried
      // cron run doesn't loop on the same notice forever.
      const duplicate = /duplicate/i.test(result.error)
      await client
        .from('tender_awards')
        .update({
          tweet_error: result.error,
          ...(duplicate ? { tweeted_at: new Date().toISOString() } : {}),
        })
        .eq('notice_id', award.notice_id)
      results.push({ notice_id: award.notice_id, ok: false, error: result.error })
    }
  }

  return NextResponse.json({ posted: results.filter((r) => r.ok).length, results })
}

export async function GET(request: Request) {
  return run(request)
}

export async function POST(request: Request) {
  return run(request)
}
