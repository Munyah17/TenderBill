import 'server-only'

import { createClient as createJsClient, type SupabaseClient } from '@supabase/supabase-js'
import { isSupabaseConfigured } from './server'

// Service-role client: bypasses RLS. Server-only — never import in client code.
export function createAdminClient(): SupabaseClient | null {
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null
  return createJsClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}
