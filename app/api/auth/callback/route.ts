import { NextResponse, type NextRequest } from 'next/server'
import { safeNextPath } from '@/lib/auth-redirect'
import { enforceDeviceCap } from '@/lib/device-cap'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  let next = safeNextPath(searchParams.get('next'))

  if (code && isSupabaseConfigured()) {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) next = '/'
    else if (data.user && data.session) {
      const cap = await enforceDeviceCap({
        userId: data.user.id,
        request,
        signOutLocal: () => supabase.auth.signOut({ scope: 'local' }),
      })
      if (cap === 'over-limit') next = '/login?error=device_limit'
    }
  }

  return new NextResponse(null, {
    status: 307,
    headers: { Location: next, 'Cache-Control': 'private, no-store' },
  })
}
