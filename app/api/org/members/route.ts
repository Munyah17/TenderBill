import { logAudit, requireAuth, requirePermission, setActiveOrgCookie } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { ORG_ROLES } from '@/lib/workspace'
import { activeOrg, api, ApiError, bodyObject, dbData, found, json, oneOf, uuid, type UserClient } from '@/lib/workspace-api'
import { type NextRequest } from 'next/server'

async function memberAt(supabase: UserClient, orgId: string, userId: string) {
  return found(dbData(await supabase.from('org_members').select('role').eq('org_id', orgId).eq('user_id', userId).maybeSingle()), 'Member')
}

async function requireAnotherOwner(supabase: UserClient, orgId: string, userId: string) {
  const other = dbData(await supabase.from('org_members').select('user_id')
    .eq('org_id', orgId).eq('role', 'owner').neq('user_id', userId).limit(1))
  if (!other?.length) throw new ApiError(409, 'An organisation must retain at least one owner')
}

export const PATCH = api(async (request: Request) => {
  const result = await requirePermission('team.manage')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  const body = await bodyObject(request)
  const userId = uuid(body.userId, 'userId')
  const role = oneOf(ORG_ROLES)(body.role, 'role')
  const current = await memberAt(supabase, orgId, userId)
  if (current.role === role) return json({ user_id: userId, role })
  const privilegedRole = role === 'admin' || role === 'vendor' || current.role === 'admin' || current.role === 'vendor'
  if (userId === ctx.user.id && ctx.orgRole !== 'owner') {
    throw new ApiError(403, 'You cannot change your own organisation role')
  }
  if (privilegedRole && ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin') {
    throw new ApiError(403, 'Only owners and admins can manage privileged organisation roles')
  }
  if ((role === 'owner' || current.role === 'owner') && ctx.orgRole !== 'owner') {
    throw new ApiError(403, 'Only owners can change organisation ownership')
  }
  if (current.role === 'owner') await requireAnotherOwner(supabase, orgId, userId)
  const member = found(dbData(await supabase.from('org_members').update({ role })
    .eq('org_id', orgId).eq('user_id', userId).eq('role', current.role).select('user_id, role').maybeSingle()), 'Member')
  await logAudit({ orgId, userId: ctx.user.id, action: 'org.member.role_changed', entity: 'org_member', entityId: userId, meta: { role } })
  return json(member)
})

export const DELETE = api(async (request: NextRequest) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  const userId = uuid((await bodyObject(request)).userId, 'userId')
  const self = userId === ctx.user.id
  if (!self && !hasPermission(ctx, 'team.manage')) throw new ApiError(403, 'Permission denied')
  const current = await memberAt(supabase, orgId, userId)
  if (!self && (current.role === 'admin' || current.role === 'vendor')
      && ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin') {
    throw new ApiError(403, 'Only owners and admins can manage privileged organisation roles')
  }
  if (current.role === 'owner') {
    if (ctx.orgRole !== 'owner') throw new ApiError(403, 'Only owners can remove another owner')
    await requireAnotherOwner(supabase, orgId, userId)
  }
  found(dbData(await supabase.from('org_members').delete().eq('org_id', orgId).eq('user_id', userId)
    .eq('role', current.role).select('user_id').maybeSingle()), 'Member')
  if (self) await setActiveOrgCookie(null, request.nextUrl.protocol === 'https:')
  await logAudit({ orgId, userId: ctx.user.id, action: self ? 'org.member.left' : 'org.member.removed', entity: 'org_member', entityId: userId })
  return json({ ok: true })
})
