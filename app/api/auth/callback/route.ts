import { NextResponse, type NextRequest } from 'next/server'
import { safeNextPath } from '@/lib/auth-redirect'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get('code')
  let next = safeNextPath(searchParams.get('next'))

  if (code && isSupabaseConfigured()) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) next = '/'
  }

  return new NextResponse(null, {
    status: 307,
    headers: { Location: next, 'Cache-Control': 'private, no-store' },
  })
}
