import { requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { parsePreferences } from '@/lib/tools'
import { api, ApiError, bodyObject, dbData, found, json } from '@/lib/workspace-api'

// GET: the signed-in user's tender feed preferences (industry, types, keywords).
export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { supabase } = result
  const profile = dbData(await supabase.from('profiles')
    .select('preferences').eq('id', result.ctx.user.id).maybeSingle())
  return json(parsePreferences(profile?.preferences))
})

// PUT: save preferences — the personalised feed is a paid feature.
export const PUT = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!isPro(ctx)) {
    throw new ApiError(402, 'Personalised tender matching is a Pro feature — upgrade to save preferences')
  }
  const preferences = parsePreferences(await bodyObject(request))
  if (preferences.categories.length > 30 || preferences.types.length > 10 || preferences.keywords.length > 30) {
    throw new ApiError(400, 'Too many preference entries — keep it focused')
  }
  const profile = found(dbData(await supabase.from('profiles')
    .update({ preferences, updated_at: new Date().toISOString() })
    .eq('id', ctx.user.id).select('id').maybeSingle()), 'Profile')
  return json({ ok: true, id: profile.id })
})
