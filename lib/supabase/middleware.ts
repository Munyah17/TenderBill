import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { isSupabaseConfigured } from './server'

const AUTH_PATHS = ['/login', '/register']
const PUBLIC_PATHS = ['/auth', '/upgrade', '/glossary', '/legal']

// '/' is the public landing page too, but since it prefixes every path it needs
// an exact match rather than startsWith.
function isPublicPath(path: string) {
  return path === '/' || path === '/tenders' || /^\/tenders\/(?:\d+|direct-[0-9a-f-]{36})\/?$/i.test(path) ||
    AUTH_PATHS.some((p) => path.startsWith(p)) || PUBLIC_PATHS.some((p) => path.startsWith(p))
}

function isAuthPath(path: string) {
  return AUTH_PATHS.some((p) => path.startsWith(p))
}

export async function updateSession(request: NextRequest) {
  if (!isSupabaseConfigured()) return NextResponse.next({ request })

  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const { data: { user } } = await supabase.auth.getUser()
  const path = request.nextUrl.pathname
  const isPublic = isPublicPath(path)

  if (!user && !isPublic) {
    const url = request.nextUrl.clone()
    url.pathname = '/login'
    url.searchParams.set('next', path)
    return NextResponse.redirect(url)
  }
  // Signed-in users hitting an auth page are bounced to the dashboard, while
  // other public pages (glossary, upgrade, landing) remain viewable.
  if (user && isAuthPath(path)) {
    const url = request.nextUrl.clone()
    url.pathname = '/'
    url.search = ''
    return NextResponse.redirect(url)
  }
  return response
}
