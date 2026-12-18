import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { DOCUMENT_TYPES, type DocumentType } from '@/lib/workspace'
import { api, ApiError, bodyObject, date, dbData, fields, found, json, nonempty, nullable, oneOf, requiredText, scopeWorkspace, text, uuid } from '@/lib/workspace-api'

const documentFields = {
  doc_type: oneOf(Object.keys(DOCUMENT_TYPES) as DocumentType[]),
  name: requiredText,
  reference: text,
  issued_on: nullable(date),
  expires_on: nullable(date),
}

export const GET = api(async () => {
  const result = await requirePermission('docs.view')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const data = dbData(await scopeWorkspace(supabase.from('documents').select('*'), ctx)
    .order('expires_on', { ascending: true, nullsFirst: false }).order('created_at', { ascending: false }))
  return json(data ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requirePermission('docs.upload')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)
  const doc = found(dbData(await supabase.from('documents').insert({
    ...fields(body, documentFields), name: requiredText(body.name, 'name'), org_id: ctx.activeOrgId, user_id: ctx.user.id,
  }).select('*').single()), 'Document')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'document.created', entity: 'document', entityId: doc.id })
  return json(doc, 201)
})

export const PATCH = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!hasPermission(ctx, 'docs.upload') && !hasPermission(ctx, 'compliance.manage')) throw new ApiError(403, 'Permission denied')
  const body = await bodyObject(request)
  const id = uuid(body.id, 'id')
  const doc = found(dbData(await scopeWorkspace(supabase.from('documents').update(nonempty(fields(body, documentFields))), ctx)
    .eq('id', id).select('*').maybeSingle()), 'Document')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'document.updated', entity: 'document', entityId: id })
  return json(doc)
})

export const DELETE = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await bodyObject(request)).id, 'id')
  const doc = found(dbData(await scopeWorkspace(supabase.from('documents')
    .select('id, user_id, storage_path'), ctx).eq('id', id).maybeSingle()), 'Document')
  if (!hasPermission(ctx, 'compliance.manage') && doc.user_id !== ctx.user.id) {
    throw new ApiError(403, 'Permission denied')
  }
  if (doc.storage_path) {
    const { error } = await supabase.storage.from('documents').remove([doc.storage_path])
    if (error) console.error(`Could not remove stored file ${doc.storage_path}:`, error.message)
  }
  found(dbData(await supabase.from('documents').delete().eq('id', id).select('id').maybeSingle()), 'Document')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'document.deleted', entity: 'document', entityId: id })
  return json({ ok: true })
})
