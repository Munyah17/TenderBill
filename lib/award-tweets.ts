import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { getAwardNoticeDetails } from '@/lib/egp'
import { postTweet } from '@/lib/twitter'

// Shared award-tweets engine — used by the daily cron AND the admin control
// room's "Run now" button. Settings come from award_tweet_settings (single
// row) so the console can tune behaviour without a redeploy.

export type AwardTweetSettings = {
  enabled: boolean
  max_per_run: number
  window_hours: number
  include_amount: boolean
}

const DEFAULT_SETTINGS: AwardTweetSettings = {
  enabled: true,
  max_per_run: 15,
  window_hours: 72,
  include_amount: true,
}

export async function loadTweetSettings(client: SupabaseClient): Promise<AwardTweetSettings> {
  const { data } = await client
    .from('award_tweet_settings')
    .select('enabled, max_per_run, window_hours, include_amount')
    .eq('id', 1)
    .maybeSingle()
  return { ...DEFAULT_SETTINGS, ...(data ?? {}) }
}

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

// X allows 280 chars — a URL counts as ~23. Keep the tweet compact and
// truncate the title first if it overflows.
function composeTweet(a: AwardRow, entity: string, appUrl: string, includeAmount: boolean): string {
  const tenderUrl = `${appUrl}/tenders/${a.tender_id}?utm_source=twitter&utm_medium=social&utm_campaign=award_posts`
  const lines = [
    `🏆 Tender Awarded 🇿🇼`,
    ``,
    `${a.title || 'Untitled tender'}`,
    `🏛️ ${entity || 'Procuring entity on eGP'}`,
    `✅ ${a.awardee || 'See notice'}`,
    includeAmount && a.contract_amount ? `💰 ${a.contract_amount}` : null,
    ``,
    tenderUrl,
  ].filter((l) => l !== null)
  const text = lines.join('\n')
  if (text.length <= 280) return text
  const overflow = text.length - 280 + 1
  lines[2] = `${lines[2]!.slice(0, Math.max(20, lines[2]!.length - overflow))}…`
  return lines.join('\n')
}

export type TweetRunResult = {
  skipped?: 'disabled' | 'none'
  posted: number
  failed: number
  results: { notice_id: number; ok: boolean; error?: string }[]
}

export async function runAwardTweets(client: SupabaseClient, appUrl: string, triggeredBy: 'cron' | 'admin'): Promise<TweetRunResult> {
  const settings = await loadTweetSettings(client)
  const { data: runRow } = await client
    .from('award_tweet_runs')
    .insert({ triggered_by: triggeredBy })
    .select('id')
    .single()
  const runId = runRow?.id as number | undefined

  async function finish(result: TweetRunResult) {
    if (runId) {
      await client.from('award_tweet_runs').update({
        finished_at: new Date().toISOString(),
        posted: result.posted,
        failed: result.failed,
        skipped: !!result.skipped,
        detail: { results: result.results, reason: result.skipped ?? null },
      }).eq('id', runId)
    }
    return result
  }

  if (!settings.enabled) {
    return finish({ skipped: 'disabled', posted: 0, failed: 0, results: [] })
  }

  // Only recent awards — without this the first run would drip out the
  // entire historical backlog forever.
  const since = new Date(Date.now() - settings.window_hours * 3_600_000).toISOString()
  const { data: awards, error } = await client
    .from('tender_awards')
    .select('notice_id, tender_id, title, awardee, award_date, source_url, contract_amount, details_fetched')
    .is('tweeted_at', null)
    .gte('first_seen', since)
    .order('notice_id', { ascending: false })
    .limit(settings.max_per_run)
  if (error) return finish({ posted: 0, failed: 0, results: [] })
  if (!awards?.length) return finish({ skipped: 'none', posted: 0, failed: 0, results: [] })

  // Entity names live on the linked tender rows — one query for all.
  const tenderIds = [...new Set(awards.map((a) => a.tender_id as string))]
  const { data: tenderRows } = await client.from('tenders').select('id, procuring_entity').in('id', tenderIds)
  const entities = new Map((tenderRows ?? []).map((t) => [t.id as string, t.procuring_entity as string]))

  const results: TweetRunResult['results'] = []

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

    const text = composeTweet(award, entities.get(award.tender_id) ?? '', appUrl, settings.include_amount)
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

  return finish({
    posted: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    results,
  })
}
