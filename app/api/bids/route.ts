import { type NextRequest } from 'next/server'
import { logAudit, requirePermission } from '@/lib/auth'
import { bidFields, checkBidStatus } from '@/lib/server-bids'
import { api, bodyObject, dbData, fields, found, json, requiredText, scopeWorkspace } from '@/lib/workspace-api'

export const GET = api(async (request: NextRequest) => {
  const result = await requirePermission('bids.view')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const tenderId = request.nextUrl.searchParams.get('tenderId')
  let query = scopeWorkspace(supabase.from('bids').select('*'), ctx)
  if (tenderId) query = query.eq('tender_id', tenderId)
  return json(dbData(await query.order('updated_at', { ascending: false })) ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requirePermission('bids.create')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)
  const values = fields(body, bidFields)
  checkBidStatus(ctx, values.status)
  const bid = found(dbData(await supabase.from('bids').insert({
    ...values, tender_id: requiredText(body.tender_id, 'tender_id'), org_id: ctx.activeOrgId, user_id: ctx.user.id, created_by: ctx.user.id,
  }).select('*').single()), 'Bid')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'bid.created', entity: 'bid', entityId: bid.id })
  return json(bid, 201)
})
