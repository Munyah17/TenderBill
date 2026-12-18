import { logAudit, requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, fields, found, json, nonempty, scopeWorkspace, text, uuid, type IdContext } from '@/lib/workspace-api'

function proGuard(isPaid: boolean) {
  if (!isPaid) throw new ApiError(402, 'Document generators are a Pro feature — upgrade to use them')
}

export const GET = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  proGuard(isPro(ctx))
  const id = uuid((await params).id, 'id')
  return json(found(dbData(await scopeWorkspace(supabase.from('generated_docs').select('*'), ctx)
    .eq('id', id).maybeSingle()), 'Document'))
})

export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  proGuard(isPro(ctx))
  const id = uuid((await params).id, 'id')
  const update = nonempty(fields(await bodyObject(request), {
    title: text,
    payload: (value, key) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, `Invalid ${key}`)
      return value
    },
  }))
  const doc = found(dbData(await scopeWorkspace(supabase.from('generated_docs')
    .update({ ...update, updated_at: new Date().toISOString() }), ctx)
    .eq('id', id).select('*').maybeSingle()), 'Document')
  return json(doc)
})

export const DELETE = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  proGuard(isPro(ctx))
  const id = uuid((await params).id, 'id')
  found(dbData(await scopeWorkspace(supabase.from('generated_docs').delete(), ctx)
    .eq('id', id).select('id').maybeSingle()), 'Document')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'generated_doc.deleted', entity: 'generated_doc', entityId: id })
  return json({ ok: true })
})
