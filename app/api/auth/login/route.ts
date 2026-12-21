import { createAdminClient } from '@/lib/supabase/admin'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import { DEVICE_LIMIT_MESSAGE, enforceDeviceCap } from '@/lib/device-cap'
import { api, ApiError, bodyObject, json, requiredText } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

// Email-or-username sign in. Username resolution stays server-side so the
// public endpoint does not expose a username -> email lookup oracle.
export const POST = api(async (request: Request) => {
  if (!isSupabaseConfigured()) throw new ApiError(503, 'Supabase is not configured')
  const body = await bodyObject(request)
  const identifier = requiredText(body.identifier, 'identifier')
  const password = requiredText(body.password, 'password')

  let email = identifier
  if (!identifier.includes('@')) {
    const admin = createAdminClient()
    if (!admin) throw new ApiError(503, 'Supabase admin access is not configured')
    const { data, error } = await admin.from('profiles')
      .select('email')
      .eq('username', identifier.toLowerCase())
      .eq('is_active', true)
      .maybeSingle()
    if (error) throw new ApiError(502, 'Could not complete the database request')
    if (!data?.email) throw new ApiError(401, 'Invalid login credentials')
    email = data.email
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw new ApiError(401, 'Invalid login credentials')
  if (data.user && data.session) {
    const cap = await enforceDeviceCap({
      userId: data.user.id,
      request,
      signOutLocal: () => supabase.auth.signOut({ scope: 'local' }),
    })
    if (cap === 'over-limit') throw new ApiError(403, DEVICE_LIMIT_MESSAGE)
  }
  return json({ ok: true })
})
