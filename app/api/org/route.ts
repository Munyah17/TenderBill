import { type NextRequest } from 'next/server'
import { logAudit, requireAuth, requirePermission, setActiveOrgCookie } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { ORG_FIELDS, type Invite, type Member, type Organisation, type ProfileSummary, type RoleOverride } from '@/lib/workspace'
import { activeOrg, api, ApiError, bodyObject, dbData, fields, found, json, nonempty, oneOf, requiredText, text, type UserClient } from '@/lib/workspace-api'

const orgFields = {
  ...Object.fromEntries(Object.keys(ORG_FIELDS).map((name) => [name, text])),
  name: requiredText,
  kind: oneOf(['business', 'government'] as const),
  employee_count: (value: unknown, key: string) => {
    if (value === null || value === undefined || value === '') return null
    const n = Number(value)
    if (!Number.isInteger(n) || n < 0) throw new ApiError(400, `${key} must be a non-negative whole number`)
    return n
  },
  business_sectors: (value: unknown) => {
    if (!Array.isArray(value)) throw new ApiError(400, 'business_sectors must be a list')
    return value.map((sector) => requiredText(sector, 'business sector'))
  },
}

async function attachProfiles(supabase: UserClient, members: Omit<Member, 'profiles'>[]): Promise<Member[]> {
  if (!members.length) return []
  const profiles = dbData(await supabase.from('profiles').select('id, email, full_name, is_active')
    .in('id', members.map((member) => member.user_id)).overrideTypes<ProfileSummary[], { merge: false }>()) ?? []
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]))
  return members.map((member) => ({ ...member, profiles: profilesById.get(member.user_id) ?? null }))
}

async function incomingInvites(supabase: UserClient, email: string): Promise<Invite[]> {
  if (!email) return []
  const pattern = email.toLowerCase().replace(/[\\%_]/g, '\\$&')
  const rows = dbData(await supabase.from('org_invites').select('id, org_id, email, role, organizations(id, name)')
    .is('accepted_at', null).ilike('email', pattern).order('created_at', { ascending: false })
    .overrideTypes<Invite[], { merge: false }>()) ?? []
  const invites = rows.filter((invite) => invite.email.toLowerCase() === email.toLowerCase())
  const missing = [...new Set(invites.filter((invite) => !invite.organizations).map((invite) => invite.org_id))]
  const admin = missing.length ? createAdminClient() : null
  if (!admin) return invites
  try {
    const { data } = await admin.from('organizations').select('id, name').in('id', missing)
    const orgs = new Map(data?.map((org) => [org.id, org]))
    return invites.map((invite) => ({ ...invite, organizations: invite.organizations ?? orgs.get(invite.org_id) ?? null }))
  } catch {
    return invites
  }
}

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = ctx.activeOrgId
  const pending = incomingInvites(supabase, ctx.user.email)
  if (!orgId) return json({ activeOrg: null, members: [], invites: [], overrides: [], myInvites: await pending })

  const [org, members, invites, overrides, myInvites] = await Promise.all([
    supabase.from('organizations').select('*').eq('id', orgId).maybeSingle().overrideTypes<Organisation, { merge: false }>(),
    supabase.from('org_members').select('user_id, role').eq('org_id', orgId).order('created_at')
      .overrideTypes<Omit<Member, 'profiles'>[], { merge: false }>()
      .then((response) => attachProfiles(supabase, dbData(response) ?? [])),
    hasPermission(ctx, 'team.invite') || hasPermission(ctx, 'team.manage')
      ? supabase.from('org_invites').select('*').eq('org_id', orgId).is('accepted_at', null).order('created_at', { ascending: false })
      : null,
    supabase.from('org_role_permissions').select('*').eq('org_id', orgId).overrideTypes<RoleOverride[], { merge: false }>(),
    pending,
  ])
  return json({ activeOrg: dbData(org), members, invites: invites ? dbData(invites) ?? [] : [], myInvites, overrides: dbData(overrides) ?? [] })
})

export const POST = api(async (request: NextRequest) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)
  const id = crypto.randomUUID()
  const orgInput = fields(body, orgFields)
  const platformAdmin = ctx.platformRole === 'super_admin' || ctx.platformRole === 'platform_admin'
  if (!platformAdmin && orgInput.kind === 'government') {
    throw new ApiError(403, 'Government workspaces are verified by platform staff')
  }
  if (!platformAdmin) orgInput.kind = 'business'
  dbData(await supabase.from('organizations')
    .insert({ ...orgInput, id, name: requiredText(body.name, 'name'), created_by: ctx.user.id }))
  const org = found(dbData(await supabase.from('organizations').select('*').eq('id', id).maybeSingle()), 'Organisation')
  await setActiveOrgCookie(org.id, request.nextUrl.protocol === 'https:')
  await logAudit({ orgId: org.id, userId: ctx.user.id, action: 'org.created', entity: 'organization', entityId: org.id })
  return json(org, 201)
})

export const PATCH = api(async (request: Request) => {
  const result = await requirePermission('org.profile.edit')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  const update = nonempty(fields(await bodyObject(request), orgFields))
  const org = found(dbData(await supabase.from('organizations').update({ ...update, updated_at: new Date().toISOString() })
    .eq('id', orgId).eq('is_active', true).select('*').maybeSingle()), 'Organisation')
  await logAudit({ orgId, userId: ctx.user.id, action: 'org.updated', entity: 'organization', entityId: orgId })
  return json(org)
})
