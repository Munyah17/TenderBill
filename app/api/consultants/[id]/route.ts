import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, fields, found, json, nonempty, oneOf, text, uuid, type IdContext } from '@/lib/workspace-api'

const CONSULTANT_STATUSES = ['pending', 'verified', 'suspended'] as const

// PATCH: staff verify/suspend consultants; consultants may edit their own
// profile details but never their own status.
export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const body = await bodyObject(request)
  const staff = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')

  if (!staff && id !== ctx.user.id) throw new ApiError(403, 'Permission denied')

  const update = nonempty(fields(body, {
    display_name: text,
    specialisation: text,
    rate_notes: text,
    ...(staff ? { status: oneOf(CONSULTANT_STATUSES) } : {}),
  }))
  if (update.status === 'verified') Object.assign(update, { verified_by: ctx.user.id })

  const row = found(dbData(await supabase.from('consultant_profiles')
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq('user_id', id).select('*').maybeSingle()), 'Consultant profile')
  await logAudit({
    userId: ctx.user.id, action: staff ? 'consultant.reviewed' : 'consultant.updated',
    entity: 'consultant_profile', entityId: id, meta: update,
  })
  return json(row)
})
