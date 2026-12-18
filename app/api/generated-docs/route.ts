import { logAudit, requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { DOC_KIND_LABELS, type DocKind } from '@/lib/tools'
import { api, ApiError, bodyObject, dbData, fields, found, json, oneOf, scopeWorkspace, text } from '@/lib/workspace-api'

const KINDS = Object.keys(DOC_KIND_LABELS) as DocKind[]

function proGuard(isPaid: boolean) {
  if (!isPaid) throw new ApiError(402, 'Document generators are a Pro feature — upgrade to use them')
}

export const GET = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  proGuard(isPro(ctx))
  const kind = new URL(request.url).searchParams.get('kind')
  let query = scopeWorkspace(supabase.from('generated_docs')
    .select('id, org_id, user_id, kind, title, created_at, updated_at'), ctx)
  if (kind && KINDS.includes(kind as DocKind)) query = query.eq('kind', kind)
  return json(dbData(await query.order('updated_at', { ascending: false }).limit(50)) ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  proGuard(isPro(ctx))
  const body = await bodyObject(request)
  const doc = found(dbData(await supabase.from('generated_docs').insert({
    ...fields(body, {
      kind: oneOf(KINDS),
      title: text,
      payload: (value, key) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, `Invalid ${key}`)
        return value
      },
    }),
    org_id: ctx.activeOrgId,
    user_id: ctx.user.id,
  }).select('*').single()), 'Document')
  await logAudit({ orgId: ctx.activeOrgId, userId: ctx.user.id, action: 'generated_doc.created', entity: 'generated_doc', entityId: doc.id })
  return json(doc, 201)
})
