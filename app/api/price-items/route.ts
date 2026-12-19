import { requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, dbData, json } from '@/lib/workspace-api'

// GET: the curated price-estimate database (USD) for ZW / ZA / CN — paid only.
// These are indicative estimates for BoQ/BoM drafting, not live market quotes.
export const GET = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  if (!isPro(ctx)) {
    throw new ApiError(402, 'The price estimate database is a Pro feature — upgrade to access it')
  }
  const supabase = createAdminClient()
  if (!supabase) throw new ApiError(503, 'Price estimate service is not configured')
  const url = new URL(request.url)
  const category = url.searchParams.get('category')?.trim()
  const q = url.searchParams.get('q')?.trim()
  let query = supabase.from('price_items').select('*').order('category').order('item')
  if (category) query = query.eq('category', category)
  if (q) query = query.or(`item.ilike.%${q.replace(/[%_]/g, '')}%,spec.ilike.%${q.replace(/[%_]/g, '')}%`)
  return json(dbData(await query.limit(200)) ?? [])
})
