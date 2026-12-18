import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { bidUpdateFields, checkAssignee, checkBidStatus, workspaceBid } from '@/lib/server-bids'
import { api, ApiError, bodyObject, dbData, fields, found, json, nonempty, scopeWorkspace, uuid, type IdContext } from '@/lib/workspace-api'

export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.edit')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const update = nonempty(fields(await bodyObject(request), bidUpdateFields))
  const current = await workspaceBid(supabase, ctx, id)
  checkBidStatus(ctx, update.status, current.status)
  if (update.assigned_to !== undefined && update.assigned_to !== current.assigned_to) {
    if (!hasPermission(ctx, 'bids.assign')) throw new ApiError(403, 'You cannot assign this bid')
    await checkAssignee(ctx, supabase, update.assigned_to)
  }
  let query = scopeWorkspace(supabase.from('bids').update({ ...update, updated_at: new Date().toISOString() }), ctx).eq('id', id)
  if (update.status !== undefined) query = query.eq('status', current.status)
  if (update.assigned_to !== undefined) {
    query = current.assigned_to === null ? query.is('assigned_to', null) : query.eq('assigned_to', current.assigned_to)
  }
  const bid = dbData(await query.select('*').maybeSingle())
  if (!bid) throw new ApiError(409, 'The bid changed. Refresh and try again.')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'bid.updated', entity: 'bid', entityId: id })
  return json(bid)
})

export const DELETE = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const current = await workspaceBid(supabase, ctx, id)
  if (!hasPermission(ctx, 'bids.delete') && (ctx.activeOrgId || current.created_by !== ctx.user.id)) {
    throw new ApiError(403, 'You cannot delete this bid')
  }
  found(dbData(await scopeWorkspace(supabase.from('bids').delete(), ctx).eq('id', id).select('id').maybeSingle()), 'Bid')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'bid.deleted', entity: 'bid', entityId: id })
  return json({ ok: true })
})
