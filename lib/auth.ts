import 'server-only'

import { createHash } from 'crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { EMPTY_AUTH, hasPermission, type AuthContext, type AuthState, type OrgRole, type Permission } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/server'

export const ACTIVE_ORG_COOKIE = 'tb_org_id'
export const PERSONAL_ORG = 'personal'

type ServerClient = Awaited<ReturnType<typeof createClient>>
export type SignedInAuth = AuthContext & { user: NonNullable<AuthContext['user']> }
type Profile = {
  full_name: string
  email: string
  platform_role: AuthContext['platformRole']
  account_type: AuthContext['accountType']
  is_active: boolean
  subscription_tier: AuthContext['plan']
}
type Membership = { role: OrgRole; organizations: { id: string; name: string; subscription_tier: AuthContext['plan']; kind?: 'business' | 'government' } }
type OrgOverride = { role: OrgRole; permission: string; allowed: boolean }
type ConsultantRow = { status: AuthContext['consultantStatus'] }

// Auth-context caching: a dashboard load fires many API calls in parallel,
// and each one would otherwise pay getUser() + 3-4 DB round-trips. Concurrent
// calls share one in-flight load; results are reused for a few seconds. The
// key covers the session token and the active-org cookie, so switching
// workspace or re-authenticating bypasses stale entries.
const AUTH_CTX_TTL_MS = 5000
const ctxCache = new Map<string, { ctx: AuthContext; expires: number }>()
const ctxInflight = new Map<string, Promise<AuthContext>>()

type CookieStore = Awaited<ReturnType<typeof cookies>>

function sessionCacheKey(cookieStore: CookieStore): string {
  const session = cookieStore.getAll()
    .filter((c) => /^sb-.+-auth-token/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((c) => c.value)
    .join('')
  const org = cookieStore.get(ACTIVE_ORG_COOKIE)?.value ?? ''
  return createHash('sha256').update(`${session}|${org}`).digest('hex')
}

async function loadAuthContext(supabase: ServerClient): Promise<AuthContext> {
  const cookieStore = await cookies()
  const key = sessionCacheKey(cookieStore)
  const hit = ctxCache.get(key)
  if (hit && hit.expires > Date.now()) return hit.ctx

  let pending = ctxInflight.get(key)
  if (!pending) {
    pending = loadAuthContextUncached(supabase, cookieStore)
    ctxInflight.set(key, pending)
    void pending.finally(() => ctxInflight.delete(key))
  }
  const ctx = await pending
  ctxCache.set(key, { ctx, expires: Date.now() + AUTH_CTX_TTL_MS })
  if (ctxCache.size > 500) {
    for (const [k, v] of ctxCache) if (v.expires <= Date.now()) ctxCache.delete(k)
  }
  return ctx
}

async function loadAuthContextUncached(supabase: ServerClient, cookieStore: CookieStore): Promise<AuthContext> {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return EMPTY_AUTH

  const [profileResult, membershipResult, consultantResult] = await Promise.all([
    supabase.from('profiles')
      .select('full_name, email, platform_role, account_type, is_active, subscription_tier')
      .eq('id', user.id)
      .maybeSingle()
      .overrideTypes<Profile, { merge: false }>(),
    supabase.from('org_members')
      .select('role, organizations!inner(id, name, is_active, subscription_tier, kind)')
      .eq('user_id', user.id)
      .eq('organizations.is_active', true)
      .order('created_at')
      .order('org_id')
      .overrideTypes<Membership[], { merge: false }>(),
    supabase.from('consultant_profiles')
      .select('status')
      .eq('user_id', user.id)
      .maybeSingle()
      .overrideTypes<ConsultantRow, { merge: false }>(),
  ])
  if (profileResult.error) throw new Error('Could not load user profile', { cause: profileResult.error })
  const profile = profileResult.data
  if (!profile?.is_active) return EMPTY_AUTH
  if (membershipResult.error) throw new Error('Could not load organisation memberships', { cause: membershipResult.error })
  // Lenient: the consultant marketplace table may not exist before migration 0005
  const consultantStatus = consultantResult.error ? null : (consultantResult.data?.status ?? null)

  const memberships = membershipResult.data.map(({ role, organizations }) => ({
    orgId: organizations.id,
    orgName: organizations.name,
    role,
    plan: organizations.subscription_tier ?? 'free',
    kind: organizations.kind ?? 'business',
  }))
  const selectedOrg = cookieStore.get(ACTIVE_ORG_COOKIE)?.value
  const activeOrg = selectedOrg === undefined
    ? memberships[0]
    : memberships.find(({ orgId }) => orgId === selectedOrg)

  const orgOverrides: AuthContext['orgOverrides'] = {}
  if (activeOrg) {
    const { data, error } = await supabase.from('org_role_permissions')
      .select('role, permission, allowed')
      .eq('org_id', activeOrg.orgId)
      .overrideTypes<OrgOverride[], { merge: false }>()
    if (error) throw new Error('Could not load organisation permissions', { cause: error })
    for (const row of data) orgOverrides[`${row.role}:${row.permission}`] = row.allowed
  }

  return {
    user: { id: user.id, email: profile.email || user.email || '', fullName: profile.full_name },
    platformRole: profile.platform_role,
    accountType: profile.account_type,
    plan: profile.subscription_tier ?? 'free',
    activeOrgId: activeOrg?.orgId ?? null,
    orgRole: activeOrg?.role ?? null,
    orgPlan: activeOrg?.plan ?? null,
    orgKind: activeOrg?.kind ?? null,
    memberships,
    orgOverrides,
    consultantStatus,
  }
}

export async function getAuthContext(): Promise<AuthState> {
  if (!isSupabaseConfigured()) return { configured: false, auth: EMPTY_AUTH }
  return { configured: true, auth: await loadAuthContext(await createClient()) }
}

type AuthGuard =
  | { ok: true; ctx: SignedInAuth; supabase: ServerClient }
  | { ok: false; response: NextResponse }

export async function requireAuth(): Promise<AuthGuard> {
  if (!isSupabaseConfigured()) {
    return { ok: false, response: NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 }) }
  }
  const supabase = await createClient()
  const ctx = await loadAuthContext(supabase)
  if (!ctx.user) {
    return { ok: false, response: NextResponse.json({ error: 'Sign in required' }, { status: 401 }) }
  }
  return { ok: true, ctx: { ...ctx, user: ctx.user }, supabase }
}

export async function setActiveOrgCookie(orgId: string | null, secure: boolean) {
  const cookieStore = await cookies()
  cookieStore.set(ACTIVE_ORG_COOKIE, orgId ?? PERSONAL_ORG, { httpOnly: true, sameSite: 'lax', secure, path: '/' })
}

export async function requirePermission(perm: Permission): Promise<AuthGuard> {
  const result = await requireAuth()
  if (result.ok && !hasPermission(result.ctx, perm)) {
    return { ok: false, response: NextResponse.json({ error: 'Permission denied' }, { status: 403 }) }
  }
  return result
}

export async function logAudit(params: {
  orgId?: string | null
  userId: string
  action: string
  entity?: string
  entityId?: string
  meta?: Record<string, unknown>
}) {
  if (!isSupabaseConfigured()) return
  try {
    const supabase = createAdminClient()
    if (!supabase) return
    const { error } = await supabase.from('audit_log').insert({
      org_id: params.orgId ?? null,
      user_id: params.userId,
      action: params.action,
      entity: params.entity ?? '',
      entity_id: params.entityId ?? '',
      meta: params.meta ?? {},
    })
    if (error) console.error('Failed to write audit log:', error.code)
  } catch {
    console.error('Failed to write audit log')
  }
}
