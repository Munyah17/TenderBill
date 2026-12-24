import { requireBillableApiKey } from '@/lib/api-billing'
import { api, dbData, found, json, scopeWorkspace, uuid, type IdContext } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

export const GET = api(async (request: Request, { params }: IdContext) => {
  const result = await requireBillableApiKey(request, 'read', 'document')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const doc = found(dbData(await scopeWorkspace(supabase.from('generated_docs').select('*'), ctx)
    .eq('id', id).maybeSingle()), 'Document')
  return json({ data: doc })
})
