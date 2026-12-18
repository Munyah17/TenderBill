import { requireAuth, requirePermission } from '@/lib/auth'
import { api, bodyObject, dbData, found, json, oneOf, requiredText } from '@/lib/workspace-api'

const kind = oneOf(['watchlist', 'favourite'] as const)

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  return json(dbData(await supabase.from('followed_tenders').select('*').eq('user_id', ctx.user.id).order('created_at', { ascending: false })) ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requirePermission('tenders.follow')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)
  const follow = found(dbData(await supabase.from('followed_tenders').upsert({
    user_id: ctx.user.id, tender_id: requiredText(body.tender_id, 'tender_id'), kind: kind(body.kind ?? 'watchlist', 'kind'),
  }, { onConflict: 'user_id,tender_id,kind' }).select('*').single()), 'Follow')
  return json(follow, 201)
})

export const DELETE = api(async (request: Request) => {
  const result = await requirePermission('tenders.follow')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)
  dbData(await supabase.from('followed_tenders').delete().eq('user_id', ctx.user.id)
    .eq('tender_id', requiredText(body.tender_id, 'tender_id')).eq('kind', kind(body.kind ?? 'watchlist', 'kind')))
  return json({ ok: true })
})
