import { logAudit, requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { isTwitterConfigured } from '@/lib/twitter'
import { loadTweetSettings, runAwardTweets } from '@/lib/award-tweets'
import { api, ApiError, bodyObject, dbData, fields, flag, int, json, nonempty, oneOf } from '@/lib/workspace-api'

function adminClient() {
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')
  return client
}

// Control-room feed: live settings, whether X credentials exist, the pending
// queue, failures awaiting attention, and the last runs.
export const GET = api(async () => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const client = adminClient()

  const [settings, pending, failed, posted, runs] = await Promise.all([
    loadTweetSettings(client),
    client.from('tender_awards')
      .select('notice_id, tender_id, title, awardee, award_date, contract_amount, details_fetched, first_seen')
      .is('tweeted_at', null).is('tweet_error', null)
      .order('notice_id', { ascending: false }).limit(50),
    client.from('tender_awards')
      .select('notice_id, tender_id, title, awardee, award_date, contract_amount, first_seen, tweet_error')
      .is('tweeted_at', null).not('tweet_error', 'is', null)
      .order('notice_id', { ascending: false }).limit(50),
    client.from('tender_awards')
      .select('notice_id, tender_id, title, awardee, award_date, contract_amount, tweeted_at')
      .not('tweeted_at', 'is', null)
      .order('tweeted_at', { ascending: false }).limit(50),
    client.from('award_tweet_runs').select('*').order('id', { ascending: false }).limit(20),
  ])

  return json({
    settings,
    twitterConfigured: isTwitterConfigured(),
    pending: dbData(pending) ?? [],
    failed: dbData(failed) ?? [],
    posted: dbData(posted) ?? [],
    runs: dbData(runs) ?? [],
  })
})

export const PATCH = api(async (request: Request) => {
  const body = await bodyObject(request)
  const action = oneOf(['update_settings', 'run_now', 'retry', 'dismiss'] as const)(body.action, 'action')
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const { ctx } = result
  const client = adminClient()

  if (action === 'update_settings') {
    const update = nonempty(fields(body, {
      enabled: flag,
      max_per_run: (v, k) => int(v, k, { min: 1, max: 50 }),
      window_hours: (v, k) => int(v, k, { min: 1, max: 336 }),
      include_amount: flag,
    }))
    const row = dbData(await client.from('award_tweet_settings')
      .update({ ...update, updated_at: new Date().toISOString(), updated_by: ctx.user.id })
      .eq('id', 1).select('enabled, max_per_run, window_hours, include_amount').maybeSingle())
    await logAudit({ userId: ctx.user.id, action: 'admin.tweet_settings.updated', entity: 'award_tweet_settings', entityId: '1', meta: update })
    return json({ ok: true, settings: row })
  }

  if (action === 'run_now') {
    if (!isTwitterConfigured()) throw new ApiError(503, 'TWITTER_* env vars are not configured in Vercel')
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '')
    const run = await runAwardTweets(client, appUrl, 'admin')
    await logAudit({ userId: ctx.user.id, action: 'admin.tweet_run.triggered', entity: 'award_tweet_runs', entityId: 'manual', meta: { posted: run.posted, failed: run.failed, skipped: run.skipped ?? null } })
    return json({ ok: true, run })
  }

  const noticeId = int(body.noticeId, 'noticeId', { min: 1 })
  if (action === 'retry') {
    // Clear the error so the notice re-enters the pending queue.
    const { error } = await client.from('tender_awards').update({ tweet_error: null }).eq('notice_id', noticeId).is('tweeted_at', null)
    if (error) throw new ApiError(502, 'Could not retry the notice')
    await logAudit({ userId: ctx.user.id, action: 'admin.tweet.retry', entity: 'tender_awards', entityId: String(noticeId) })
    return json({ ok: true })
  }

  // dismiss — mark posted without tweeting so it leaves the queue.
  const { error } = await client.from('tender_awards')
    .update({ tweeted_at: new Date().toISOString(), tweet_error: null }).eq('notice_id', noticeId).is('tweeted_at', null)
  if (error) throw new ApiError(502, 'Could not dismiss the notice')
  await logAudit({ userId: ctx.user.id, action: 'admin.tweet.dismissed', entity: 'tender_awards', entityId: String(noticeId) })
  return json({ ok: true })
})
