import { requireBillableApiKey } from '@/lib/api-billing'
import { DOC_KIND_LABELS, type DocKind } from '@/lib/tools'
import { api, ApiError, dbData, json, scopeWorkspace } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

const KINDS = Object.keys(DOC_KIND_LABELS) as DocKind[]

// BoQ, BoM, invoice and quotation drafts generated in the workspace.
export const GET = api(async (request: Request) => {
  const result = await requireBillableApiKey(request, 'read', 'list')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const kind = new URL(request.url).searchParams.get('kind')
  if (kind && !KINDS.includes(kind as DocKind)) throw new ApiError(400, 'Invalid kind')
  let query = scopeWorkspace(supabase.from('generated_docs')
    .select('id, org_id, user_id, kind, title, created_at, updated_at'), ctx)
  if (kind) query = query.eq('kind', kind)
  return json({ data: dbData(await query.order('updated_at', { ascending: false }).limit(500)) ?? [] })
})
