import { requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, dbData, json } from '@/lib/workspace-api'

// Searchable user directory for the management console. Query params:
//   ?q=         matches email, full_name or username (ilike)
//   &plan=      free|pro|managed
//   &role=      platform role | 'none' for users with no staff role
//   &status=    active|inactive
export const GET = api(async (req: Request) => {
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const url = new URL(req.url)
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100)
  const plan = url.searchParams.get('plan') ?? ''
  const role = url.searchParams.get('role') ?? ''
  const status = url.searchParams.get('status') ?? ''

  let query = client.from('profiles')
    .select('id,email,username,full_name,account_type,platform_role,subscription_tier,subscription_expires_at,is_active,created_at')
    .order('created_at', { ascending: false })
    .limit(200)
  if (q) {
    const pattern = `%${q.replace(/[%_]/g, '')}%`
    query = query.or(`email.ilike.${pattern},full_name.ilike.${pattern},username.ilike.${pattern}`)
  }
  if (plan) query = query.eq('subscription_tier', plan)
  if (role === 'none') query = query.is('platform_role', null)
  else if (role) query = query.eq('platform_role', role)
  if (status === 'active') query = query.eq('is_active', true)
  else if (status === 'inactive') query = query.eq('is_active', false)

  return json({ users: dbData(await query) ?? [] })
})
