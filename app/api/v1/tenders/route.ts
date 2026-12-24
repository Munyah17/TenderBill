import { requireBillableApiKey } from '@/lib/api-billing'
import { PRIVATE_LISTING_FEE_USD } from '@/lib/direct'
import { isPro } from '@/lib/permissions'
import { tenderFeed } from '@/lib/server-tenders'
import { api, ApiError, bodyObject, dbData, fields, found, json, requiredText } from '@/lib/workspace-api'
import { directFields } from '@/app/api/tenders/direct/fields'

export const dynamic = 'force-dynamic'

function boundedLimit(value: string | null, fallback = 200) {
  const limit = Number(value ?? fallback)
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new ApiError(400, 'limit must be an integer between 1 and 500')
  return limit
}

export const GET = api(async (request: Request) => {
  const result = await requireBillableApiKey(request, 'read', 'list')
  if (!result.ok) return result.response
  const params = new URL(request.url).searchParams
  const source = params.get('source')
  if (source && source !== 'egp' && source !== 'direct') throw new ApiError(400, 'source must be egp or direct')
  const limit = boundedLimit(params.get('limit'))
  const offsetValue = Number(params.get('offset') ?? 0)
  if (!Number.isInteger(offsetValue) || offsetValue < 0) throw new ApiError(400, 'offset must be a non-negative integer')
  const q = params.get('q')?.toLowerCase()

  const { tenders, fetchedAt, scan } = await tenderFeed()
  const filtered = tenders.filter((tender) => {
    if (source && tender.source !== source) return false
    if (q && !`${tender.title} ${tender.procuringEntity} ${tender.controlNumber}`.toLowerCase().includes(q)) return false
    return true
  })
  return json({
    data: filtered.slice(offsetValue, offsetValue + limit),
    meta: { count: Math.min(limit, filtered.length - offsetValue), total: filtered.length, offset: offsetValue, limit, fetchedAt, scan },
  })
})

// Create a private listing from an ERP/procurement system. It enters the same
// moderation and $20 publishing-fee pipeline as listings submitted in the UI.
export const POST = api(async (request: Request) => {
  const result = await requireBillableApiKey(request, 'write', 'write')
  if (!result.ok) return result.response
  const { ctx, supabase, apiKey } = result
  if (!ctx.activeOrgId) throw new ApiError(409, 'Tender publishing requires an organisation-scoped API key')
  const body = await bodyObject(request)
  const paid = isPro(ctx) || ctx.orgKind === 'government'
  const listing = found(dbData(await supabase.from('direct_tenders').insert({
    ...fields(body, directFields),
    title: requiredText(body.title, 'title'),
    procuring_entity: requiredText(body.procuring_entity, 'procuring_entity'),
    org_id: ctx.activeOrgId,
    created_by: ctx.user.id,
    status: paid ? 'pending' : 'awaiting_payment',
    publish_fee_usd: paid ? 0 : PRIVATE_LISTING_FEE_USD,
    fee_paid: paid,
  }).select('*').single()), 'Listing')
  await supabase.from('audit_log').insert({
    org_id: ctx.activeOrgId,
    user_id: ctx.user.id,
    action: 'api.direct_tender.created',
    entity: 'direct_tender',
    entity_id: listing.id,
    meta: { api_key_id: apiKey.id },
  })
  return json({ data: listing }, 201)
})
