import { requireBillableApiKey } from '@/lib/api-billing'
import { directDetail, type DirectTender } from '@/lib/direct'
import { cache, getTenderDetail } from '@/lib/egp'
import { api, ApiError, dbData, found, json, uuid, type IdContext } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

export const GET = api(async (request: Request, { params }: IdContext) => {
  const result = await requireBillableApiKey(request, 'read', 'detail')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const { id } = await params

  if (id.startsWith('direct-')) {
    const directId = uuid(id.slice('direct-'.length), 'id')
    const row = found(dbData(await supabase.from('direct_tenders')
      .select('*')
      .eq('id', directId)
      .maybeSingle()) as DirectTender | null, 'Tender')
    if (row.status !== 'published' && row.org_id !== ctx.activeOrgId) throw new ApiError(404, 'Tender not found')
    return json({ data: directDetail(row) })
  }

  if (!/^\d+$/.test(id)) throw new ApiError(400, 'Invalid tender id')
  try {
    const detail = await getTenderDetail(id)
    const award = cache.awards.get(id)
    return json({ data: award ? { ...detail, award } : detail })
  } catch (error) {
    throw new ApiError(502, error instanceof Error ? error.message : 'Failed to fetch tender')
  }
})
