import { requireBillableApiKey } from '@/lib/api-billing'
import { api, dbData, json, scopeWorkspace } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

// Workspace bid pipeline for ERP/accounting reconciliation.
export const GET = api(async (request: Request) => {
  const result = await requireBillableApiKey(request, 'read', 'list')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const params = new URL(request.url).searchParams
  let query = scopeWorkspace(supabase.from('bids').select('*'), ctx)
  const tenderId = params.get('tender_id')
  const status = params.get('status')
  if (tenderId) query = query.eq('tender_id', tenderId)
  if (status) query = query.eq('status', status)
  return json({ data: dbData(await query.order('updated_at', { ascending: false }).limit(500)) ?? [] })
})
