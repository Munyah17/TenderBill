import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { PRIVATE_LISTING_FEE_USD } from '@/lib/direct'
import { hasPermission, isPro } from '@/lib/permissions'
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
  const body = await bodyObject(request)
  // Publishing is free on paid tiers and for government entities; other free
  // workspaces pay a once-off fee and the listing waits in `awaiting_payment`
  // until staff confirm payment.
  let paid = isPro(ctx)
  if (!paid && orgId) {
    const org = dbData(await admin.from('organizations').select('kind').eq('id', orgId).maybeSingle())
    paid = org?.kind === 'government'
  }
  const listing = found(dbData(await admin.from('direct_tenders').insert({
    ...fields(body, directFields),
    title: requiredText(body.title, 'title'),
    procuring_entity: requiredText(body.procuring_entity, 'procuring_entity'),
    org_id: orgId,
    created_by: ctx.user.id,
    status: paid ? 'pending' : 'awaiting_payment',
    publish_fee_usd: paid ? 0 : PRIVATE_LISTING_FEE_USD,
    fee_paid: paid,
  }).select('*').single()), 'Listing')
  await logAudit({ orgId, userId: ctx.user.id, action: 'direct_tender.created', entity: 'direct_tender', entityId: listing.id })
  return json(listing, 201)
})
