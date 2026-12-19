import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission, MANAGED_MONTHLY_CAP } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, fields, found, json, requiredText, text, type UserClient } from '@/lib/workspace-api'

const requestFields = {
  tender_title: text,
  tender_entity: text,
  tender_closing: text,
  message: text,
}

// Statuses that consume the monthly Platinum allowance — declined/cancelled
// requests never reached the consultants, so they don't burn the quota.
const CONSUMING_STATUSES = ['requested', 'quoted', 'accepted', 'in_progress', 'submitted', 'awarded', 'unsuccessful']

function monthStart(): string {
  const d = new Date()
  d.setUTCDate(1)
  d.setUTCHours(0, 0, 0, 0)
  return d.toISOString()
}

// Count this calendar month's managed engagements for the caller's workspace
// (the whole org shares one cap; personal workspaces count the user's own).
function scopeCount(supabase: UserClient, ctx: { user: { id: string }; activeOrgId: string | null }) {
  let query = supabase
    .from('managed_requests')
    .select('*', { count: 'exact', head: true })
    .in('status', CONSUMING_STATUSES)
    .gte('created_at', monthStart())
  query = ctx.activeOrgId
    ? query.eq('org_id', ctx.activeOrgId)
    : query.eq('user_id', ctx.user.id).is('org_id', null)
  return query
}

export const GET = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const params = new URL(request.url).searchParams
  // ?usage=1 — how many managed engagements the workspace has used this month
  if (params.get('usage') === '1') {
    const { count, error } = await scopeCount(supabase, ctx)
    if (error) throw new ApiError(502, 'Could not complete the database request')
    return json({ used: count ?? 0, cap: MANAGED_MONTHLY_CAP })
  }
  let query = supabase.from('managed_requests').select('*').order('created_at', { ascending: false })
  // ?assigned=1 — consultant desk: only requests assigned to this consultant
  const staffView = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
  if (params.get('assigned') === '1') {
    query = query.eq('assigned_consultant', ctx.user.id)
  } else if (!staffView) {
    query = ctx.activeOrgId
      ? query.or(`user_id.eq.${ctx.user.id},org_id.eq.${ctx.activeOrgId}`)
      : query.eq('user_id', ctx.user.id)
  }
  return json(dbData(await query) ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  // Managed work is Platinum-only and, inside an organisation, reserved for
  // members with billing authority. Staff bypass is for support/account work.
  const staffBypass = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
  if (!staffBypass) {
    if (ctx.plan !== 'managed' && ctx.orgPlan !== 'managed') {
      throw new ApiError(402, 'The managed bid service requires the Platinum plan')
    }
    if (ctx.activeOrgId && !hasPermission(ctx, 'org.billing')) {
      throw new ApiError(403, 'Only members with billing authority can request managed work')
    }
    const { count, error } = await scopeCount(supabase, ctx)
    if (error) throw new ApiError(502, 'Could not complete the database request')
    if ((count ?? 0) >= MANAGED_MONTHLY_CAP) {
      throw new ApiError(429,
        `Monthly managed service limit reached — your workspace can request up to ${MANAGED_MONTHLY_CAP} full tender preparations per month. The count resets on the 1st of next month, or contact our team for a custom arrangement.`)
    }
  }
  const body = await bodyObject(request)
  const row = found(dbData(await supabase.from('managed_requests').insert({
    ...fields(body, requestFields),
    tender_id: requiredText(body.tender_id, 'tender_id'),
    org_id: ctx.activeOrgId,
    user_id: ctx.user.id,
  }).select('*').single()), 'Managed request')
  await logAudit({
    orgId: ctx.activeOrgId, userId: ctx.user.id,
    action: 'managed.requested', entity: 'managed_request', entityId: row.id,
    meta: { tender_id: row.tender_id },
  })
  return json(row, 201)
})
