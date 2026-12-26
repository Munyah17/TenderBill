import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { activeOrg, api, ApiError, bodyObject, dbData, fields, found, json, requiredText } from '@/lib/workspace-api'
import { directFields } from './fields'

export const dynamic = 'force-dynamic'

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  // PRAZ / eGP officers review every listing; vendors see their own org's.
  if (hasPermission(ctx, 'procure.manage')) {
    const rows = dbData(await supabase.from('direct_tenders')
      .select('*, organizations(name)')
      .order('created_at', { ascending: false })) as Record<string, unknown>[] | null
    return json(rows ?? [])
  }
  if (!ctx.activeOrgId) return json([])
  const rows = dbData(await supabase.from('direct_tenders')
    .select('*')
    .eq('org_id', ctx.activeOrgId)
    .order('created_at', { ascending: false }))
  return json(rows ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requirePermission('tenders.list')
  if (!result.ok) return result.response
  const { ctx } = result
  const admin = createAdminClient()
  if (!admin) throw new ApiError(503, 'Listing service is not configured')
  const orgId = activeOrg(ctx)
  if (!orgId) throw new ApiError(403, 'Direct listings must be posted under an organisation workspace')
  // Private listings are an Enterprise plan feature — only organisations on a
  // paid plan may post them. (Enterprise checkout activates the 'pro' tier on
  // the org; 'managed' is the Platinum tier.)
  if (!ctx.orgPlan || ctx.orgPlan === 'free') {
    throw new ApiError(403, 'Private listings are an Enterprise plan feature — upgrade your organisation to post tenders')
  }
  const body = await bodyObject(request)
  const listing = found(dbData(await admin.from('direct_tenders').insert({
    ...fields(body, directFields),
    title: requiredText(body.title, 'title'),
    procuring_entity: requiredText(body.procuring_entity, 'procuring_entity'),
    org_id: orgId,
    created_by: ctx.user.id,
    status: 'pending',
    publish_fee_usd: 0,
    fee_paid: true,
  }).select('*').single()), 'Listing')
  await logAudit({ orgId, userId: ctx.user.id, action: 'direct_tender.created', entity: 'direct_tender', entityId: listing.id })
  return json(listing, 201)
})
