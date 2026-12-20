import { logAudit, requireAuth, type SignedInAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, bodyObject, dbData, fields, found, json, requiredText, uuid, type IdContext } from '@/lib/workspace-api'
import { directFields } from '../fields'

export const dynamic = 'force-dynamic'

type DirectRow = { id: string; org_id: string; status: string; created_by: string }

const PUBLIC_LISTING_FIELDS = 'id,title,reference,procuring_entity,description,category_names,closing_ts,closing_date,delivery_location,contact_email,contact_phone,status,published_at,created_at,updated_at,organizations(name)'

export const GET = api(async (_request: Request, { params }: IdContext) => {
  const { id } = await params
  const result = await requireAuth()
  if (!result.ok) {
    const admin = createAdminClient()
    if (!admin) return result.response
    const listing = found(dbData(await admin.from('direct_tenders')
      .select(PUBLIC_LISTING_FIELDS)
      .eq('id', uuid(id, 'id'))
      .eq('status', 'published')
      .maybeSingle()) as Record<string, unknown> | null, 'Listing')
    return json({ listing })
  }
  const { supabase } = result
  const listing = found(dbData(await supabase.from('direct_tenders')
    .select('*, organizations(name)')
    .eq('id', uuid(id, 'id'))
    .maybeSingle()) as Record<string, unknown> | null, 'Listing')
  return json({ listing })
})

function isOrgMember(ctx: SignedInAuth, orgId: string) {
  return ctx.activeOrgId === orgId || ctx.memberships.some((m) => m.orgId === orgId)
}

export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const { id } = await params
  const row = found(
    dbData(await supabase.from('direct_tenders').select('*').eq('id', uuid(id, 'id')).maybeSingle()) as DirectRow | null,
    'Listing',
  )
  const body = await bodyObject(request)
  const officer = hasPermission(ctx, 'procure.manage')
  const member = isOrgMember(ctx, row.org_id) && hasPermission(ctx, 'tenders.list')

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }

  // Staff confirm the publishing fee — moves the listing into review
  if (body.fee_paid !== undefined) {
    if (!officer) throw new ApiError(403, 'Only platform staff can mark publishing fees as paid')
    if (body.fee_paid !== true) throw new ApiError(400, 'fees can only be marked as paid')
    update.fee_paid = true
    if (row.status === 'awaiting_payment') update.status = 'pending'
  }

  const status = body.status
  if (status === 'published' || status === 'rejected') {
    if (!officer) throw new ApiError(403, 'Only PRAZ / eGP officers can moderate listings')
    if (status === 'published' && row.status === 'awaiting_payment') {
      throw new ApiError(409, 'The publishing fee is still outstanding — confirm payment first')
    }
    update.status = status
    update.rejection_reason = status === 'rejected' ? requiredText(body.rejection_reason, 'rejection_reason') : ''
    if (status === 'published') update.published_at = new Date().toISOString()
  } else if (status === 'closed') {
    if (!officer && !member) throw new ApiError(403, 'Only the owning organisation can close this listing')
    if (row.status === 'closed' || row.status === 'rejected') {
      throw new ApiError(409, `A ${row.status} listing cannot be closed`)
    }
    update.status = 'closed'
  } else if (status !== undefined) {
    throw new ApiError(400, 'Invalid status')
  }

  const edits = fields(body, directFields)
  if (Object.keys(edits).length) {
    if (!officer && !member) throw new ApiError(403, 'Only the owning organisation can edit this listing')
    if (!officer && row.status !== 'pending' && row.status !== 'awaiting_payment') {
      throw new ApiError(409, 'Only pending listings can be edited')
    }
    Object.assign(update, edits)
  }
  if (Object.keys(update).length === 1) throw new ApiError(400, 'No supported fields were provided')

  const updated = found(dbData(await supabase.from('direct_tenders')
    .update(update).eq('id', row.id).select('*').maybeSingle()), 'Listing')
  await logAudit({
    orgId: row.org_id, userId: ctx.user.id, action: 'direct_tender.updated',
    entity: 'direct_tender', entityId: row.id, meta: { status: (update.status as string | undefined) ?? row.status },
  })
  return json(updated)
})

export const DELETE = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const { id } = await params
  const row = found(
    dbData(await supabase.from('direct_tenders').select('id, org_id, status').eq('id', uuid(id, 'id')).maybeSingle()) as DirectRow | null,
    'Listing',
  )
  const officer = hasPermission(ctx, 'procure.manage')
  const orgAdmin = ctx.memberships.some((m) => m.orgId === row.org_id && (m.role === 'owner' || m.role === 'admin'))
  if (!officer && !orgAdmin) throw new ApiError(403, 'Only organisation admins or platform staff can delete listings')
  if (!officer && row.status !== 'pending' && row.status !== 'rejected' && row.status !== 'awaiting_payment') {
    throw new ApiError(409, 'Only pending, unpaid or rejected listings can be deleted')
  }
  dbData(await supabase.from('direct_tenders').delete().eq('id', row.id))
  await logAudit({ orgId: row.org_id, userId: ctx.user.id, action: 'direct_tender.deleted', entity: 'direct_tender', entityId: row.id })
  return json({ ok: true })
})
