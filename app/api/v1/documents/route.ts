import { requireBillableApiKey } from '@/lib/api-billing'
import { api, dbData, json, scopeWorkspace } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

const COLUMNS = 'id, org_id, user_id, doc_type, name, reference, issued_on, expires_on, file_name, file_size, file_type, created_at'

// Compliance vault metadata for ERP/GRC integrations. File bytes remain behind
// the authenticated app API; this endpoint intentionally omits storage_path.
export const GET = api(async (request: Request) => {
  const result = await requireBillableApiKey(request, 'read', 'list')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const docType = new URL(request.url).searchParams.get('doc_type')
  let query = scopeWorkspace(supabase.from('documents').select(COLUMNS), ctx)
  if (docType) query = query.eq('doc_type', docType)
  return json({ data: dbData(await query.order('expires_on', { ascending: true, nullsFirst: false }).limit(500)) ?? [] })
})
