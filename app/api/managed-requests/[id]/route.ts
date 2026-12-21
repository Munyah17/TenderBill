import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { MANAGED_STATUSES, type ManagedStatus } from '@/lib/workspace'
import { api, ApiError, bodyObject, dbData, fields, found, json, nonempty, text, uuid, type IdContext } from '@/lib/workspace-api'

// Statuses the requester (or their org admin) may set themselves — responding
// to a quote or cancelling. 'accepted' is deliberately excluded: acceptance
// requires a signed service agreement via POST .../accept.
const CLIENT_STATUSES: ManagedStatus[] = ['declined', 'cancelled']
// Work statuses an assigned verified consultant may set on their engagements.
const CONSULTANT_STATUSES: ManagedStatus[] = ['in_progress', 'submitted', 'awarded', 'unsuccessful']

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
  const staff = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')

  const row = found(dbData(await supabase.from('managed_requests')
    .select('id, org_id, user_id, status, assigned_consultant').eq('id', id).maybeSingle()), 'Managed request')
  const isAssignee = row.assigned_consultant === ctx.user.id && ctx.consultantStatus === 'verified'
  const isClientActor = row.user_id === ctx.user.id
    || (row.org_id !== null && row.org_id === ctx.activeOrgId && (ctx.orgRole === 'owner' || ctx.orgRole === 'admin'))
  if (!staff && !isAssignee && !isClientActor) throw new ApiError(403, 'Permission denied')

  const update = nonempty(fields(body, {
    status: (value, key) => {
      const status = MANAGED_STATUSES.find((s) => s === value)
      if (!status) throw new ApiError(400, `Invalid ${key}`)
      if (status === 'accepted' && !staff) {
        throw new ApiError(409, 'Accepting a quote requires signing the Managed Services & Success Fee Agreement — use the signed acceptance action')
      }
      const allowed = staff || (isAssignee ? CONSULTANT_STATUSES : CLIENT_STATUSES).includes(status)
      if (!allowed) throw new ApiError(403, 'You cannot set that status')
      return status
    },
    ...(staff ? {
      success_fee_pct: feePct,
      platform_fee_pct: feePct,
      quote_notes: text,
      message: text,
      assigned_consultant: (value: unknown) => value === null ? null : uuid(value, 'assigned_consultant'),
    } : isAssignee ? { consultant_notes: text, message: text } : { message: text }),
  }))

  if ('assigned_consultant' in update && update.assigned_consultant) {
    const consultant = dbData(await supabase.from('consultant_profiles')
      .select('user_id').eq('user_id', update.assigned_consultant).eq('status', 'verified').maybeSingle())
    if (!consultant) throw new ApiError(400, 'That consultant is not verified yet')
  }

  const saved = found(dbData(await supabase.from('managed_requests')
    .update({ ...update, ...(staff && { handled_by: ctx.user.id }), updated_at: new Date().toISOString() })
    .eq('id', id).select('*').maybeSingle()), 'Managed request')
  await logAudit({
    orgId: row.org_id, userId: ctx.user.id,
    action: 'managed.updated', entity: 'managed_request', entityId: id, meta: update,
  })
  return json(saved)
})
