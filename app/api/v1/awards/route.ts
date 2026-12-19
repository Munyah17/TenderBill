import { requireApiKey } from '@/lib/api-keys'
import { cache, ensureScheduled } from '@/lib/egp'
import { api, json } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

export const GET = api(async (request: Request) => {
  const result = await requireApiKey(request, 'read')
  if (!result.ok) return result.response
  ensureScheduled()
  const awards = [...cache.awardList].sort((a, b) => Number(b.noticeId) - Number(a.noticeId)).slice(0, 100)
  return json({ data: awards, meta: { count: awards.length, fetchedAt: cache.fetchedAt } })
})
