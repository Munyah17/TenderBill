import { requireAuth } from '@/lib/auth'
import { api, bodyObject, dbData, json } from '@/lib/workspace-api'

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const rows = dbData(await supabase.from('notifications')
    .select('*')
    .eq('user_id', ctx.user.id)
    .order('created_at', { ascending: false })
    .limit(50)) as { read: boolean }[] | null
  return json({
    notifications: rows ?? [],
    unread: (rows ?? []).filter((n) => !n.read).length,
  })
})

// PATCH { id } marks one read; { all: true } marks everything read.
export const PATCH = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request).catch(() => ({} as Record<string, unknown>))
  let query = supabase.from('notifications')
    .update({ read: true })
    .eq('user_id', ctx.user.id)
    .eq('read', false)
  if (body.all !== true) {
    query = query.eq('id', Number(body.id))
  }
  const { error } = await query
  if (error) return json({ error: 'Could not update notifications' }, 502)
  return json({ ok: true })
})
