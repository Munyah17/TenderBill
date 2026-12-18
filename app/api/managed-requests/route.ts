import { logAudit, requireAuth } from '@/lib/auth'
import { api, bodyObject, dbData, fields, found, json, requiredText, text } from '@/lib/workspace-api'

const requestFields = {
  tender_title: text,
  tender_entity: text,
  tender_closing: text,
  message: text,
}

export const GET = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  let query = supabase.from('managed_requests').select('*').order('created_at', { ascending: false })
  // ?assigned=1 — consultant desk: only requests assigned to this consultant
  if (new URL(request.url).searchParams.get('assigned') === '1') {
    query = query.eq('assigned_consultant', ctx.user.id)
  } else if (!ctx.platformRole) {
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
