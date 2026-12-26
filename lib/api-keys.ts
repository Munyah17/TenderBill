import 'server-only'

import { createHash, randomBytes } from 'crypto'
import { NextResponse } from 'next/server'
import type { SignedInAuth } from '@/lib/auth'
import type { OrgRole } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { ApiError, type UserClient } from '@/lib/workspace-api'

export type ApiKeyScope = 'read' | 'write'
export const API_KEY_SCOPES: ApiKeyScope[] = ['read', 'write']

export interface ApiKeyRow {
  id: string
  user_id: string
  org_id: string | null
  name: string
  prefix: string
  key_hash: string
  scopes: ApiKeyScope[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

export function hashApiKey(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}

export function generateApiKey() {
  const secret = `tb_${randomBytes(32).toString('base64url')}`
  return { secret, prefix: secret.slice(0, 12), hash: hashApiKey(secret) }
}

type ApiKeyGuard =
  | { ok: true; ctx: SignedInAuth; supabase: UserClient; apiKey: ApiKeyRow; ownerPlatformRole: string | null }
  | { ok: false; response: NextResponse }

function bearerToken(request: Request): string {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(tb_[A-Za-z0-9_-]{20,})$/i.exec(header.trim())
  if (!match) throw new ApiError(401, 'Missing or invalid Tenderpreneur API key')
  return match[1]
}

// Bearer-token authentication for machine integrations. API keys are bound to
// one workspace (personal or organisation) and deliberately never carry
// platform-staff powers, even when created by an administrator.
export async function requireApiKey(request: Request, scope: ApiKeyScope): Promise<ApiKeyGuard> {
  const admin = createAdminClient()
  if (!admin) {
    return { ok: false, response: NextResponse.json({ error: 'API access is not configured' }, { status: 503 }) }
  }
  try {
    const secret = bearerToken(request)
    const { data: key, error } = await admin.from('api_keys')
      .select('id, user_id, org_id, name, prefix, key_hash, scopes, last_used_at, revoked_at, created_at')
      .eq('key_hash', hashApiKey(secret))
      .is('revoked_at', null)
      .maybeSingle()
      .overrideTypes<ApiKeyRow, { merge: false }>()
    if (error) throw new ApiError(502, 'Could not complete the database request')
    if (!key || !key.scopes.includes(scope)) throw new ApiError(401, 'Missing or invalid Tenderpreneur API key')

    const { data: profile, error: profileError } = await admin.from('profiles')
      .select('id, email, full_name, account_type, is_active, subscription_tier, platform_role')
      .eq('id', key.user_id)
      .eq('is_active', true)
      .maybeSingle()
    if (profileError) throw new ApiError(502, 'Could not complete the database request')
    if (!profile) throw new ApiError(401, 'API key owner is no longer active')

    let orgRole: OrgRole | null = null
    let orgPlan: SignedInAuth['orgPlan'] = null
    let orgKind: SignedInAuth['orgKind'] = null
    const memberships: SignedInAuth['memberships'] = []
    if (key.org_id) {
      const [{ data: org, error: orgError }, { data: member, error: memberError }] = await Promise.all([
        admin.from('organizations').select('id, name, is_active, subscription_tier, kind').eq('id', key.org_id).maybeSingle(),
        admin.from('org_members').select('role').eq('org_id', key.org_id).eq('user_id', key.user_id).maybeSingle(),
      ])
      if (orgError || memberError) throw new ApiError(502, 'Could not complete the database request')
      if (!org?.is_active || !member) throw new ApiError(401, 'API key workspace is no longer active')
      orgRole = member.role
      const plan = org.subscription_tier ?? 'free'
      const kind = org.kind ?? 'business'
      orgPlan = plan
      orgKind = kind
      memberships.push({ orgId: org.id, orgName: org.name, role: member.role, plan, kind })
    }

    const entitled = profile.platform_role !== null
      || profile.subscription_tier !== 'free'
      || (orgPlan !== null && orgPlan !== 'free')
    if (!entitled) throw new ApiError(402, 'API integrations are a paid feature')

    // Best-effort telemetry; never fail an integration call because this
    // non-critical timestamp update raced with a revocation.
    void admin.from('api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', key.id).then()

    const ctx: SignedInAuth = {
      user: { id: profile.id, email: profile.email, fullName: profile.full_name },
      platformRole: null,
      accountType: profile.account_type ?? 'individual',
      plan: profile.subscription_tier ?? 'free',
      activeOrgId: key.org_id,
      orgRole,
      orgPlan,
      orgKind,
      memberships,
      orgOverrides: {},
      consultantStatus: null,
    }
    return { ok: true, ctx, supabase: admin, apiKey: key, ownerPlatformRole: profile.platform_role ?? null }
  } catch (error) {
    if (error instanceof ApiError) {
      return { ok: false, response: NextResponse.json({ error: error.message }, { status: error.status }) }
    }
    throw error
  }
}
