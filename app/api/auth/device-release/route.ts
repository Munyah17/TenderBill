import { releaseDevice } from '@/lib/device-cap'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'
import { api, json } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

// Frees this browser's device slot on sign-out. Best-effort: returns ok even
// without a session so client sign-out flows never break on it.
export const POST = api(async () => {
  if (!isSupabaseConfigured()) return json({ ok: true })
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (data.user) await releaseDevice(data.user.id)
  return json({ ok: true })
})
