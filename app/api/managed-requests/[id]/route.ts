import { logAudit, requireAuth } from '@/lib/auth'
import { MANAGED_STATUSES, type ManagedStatus } from '@/lib/workspace'
import { api, ApiError, bodyObject, dbData, fields, found, json, nonempty, text, uuid, type IdContext } from '@/lib/workspace-api'

// Statuses the requester (or their org admin) may set themselves — responding
// to a quote or cancelling. Everything else is staff-driven.
const CLIENT_STATUSES: ManagedStatus[] = ['accepted', 'declined', 'cancelled']

function feePct(value: unknown, key: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
    throw new ApiError(400, `${key} must be a percentage between 0 and 100`)
  }
  return value
}

export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const body = await bodyObject(request)
  const staff = Boolean(ctx.platformRole)

  const update = nonempty(fields(body, {
    status: (value, key) => {
      const status = MANAGED_STATUSES.find((s) => s === value)
      if (!status) throw new ApiError(400, `Invalid ${key}`)
      if (!staff && !CLIENT_STATUSES.includes(status)) {
        throw new ApiError(403, 'Only the platform team can set that status')
      }
      return status
    },
    ...(staff ? { success_fee_pct: feePct, quote_notes: text, message: text } : { message: text }),
  }))

  const row = found(dbData(await supabase.from('managed_requests')
    .update({ ...update, ...(staff && { handled_by: ctx.user.id }), updated_at: new Date().toISOString() })
    .eq('id', id).select('*').maybeSingle()), 'Managed request')
  await logAudit({
    orgId: row.org_id, userId: ctx.user.id,
    action: 'managed.updated', entity: 'managed_request', entityId: id, meta: update,
  })
  return json(row)
})
