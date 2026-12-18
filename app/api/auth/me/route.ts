import { NextResponse, type NextRequest } from 'next/server'
import { getAuthContext, requireAuth, setActiveOrgCookie } from '@/lib/auth'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET() {
  return NextResponse.json(await getAuthContext(), { headers })
}

export async function POST(request: NextRequest) {
  const result = await requireAuth()
  if (!result.ok) return result.response

  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || !('orgId' in body) ||
      (body.orgId !== null && typeof body.orgId !== 'string')) {
    return NextResponse.json({ error: 'orgId must be a string or null' }, { status: 400 })
  }

  const { orgId } = body
  if (orgId !== null && !result.ctx.memberships.some((membership) => membership.orgId === orgId)) {
    return NextResponse.json({ error: 'You are not a member of this organisation' }, { status: 403 })
  }

  await setActiveOrgCookie(orgId, request.nextUrl.protocol === 'https:')
  return NextResponse.json(await getAuthContext(), { headers })
}
