import { logAudit, requirePermission } from '@/lib/auth'
import { ORG_ROLES } from '@/lib/workspace'
import { activeOrg, api, ApiError, bodyObject, dbData, email, found, json, oneOf, uuid } from '@/lib/workspace-api'

export const POST = api(async (request: Request) => {
  const result = await requirePermission('team.invite')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  const body = await bodyObject(request)
  const role = oneOf(ORG_ROLES)(body.role, 'role')
  if (role === 'owner' && ctx.orgRole !== 'owner') throw new ApiError(403, 'Only owners can invite another owner')
  if ((role === 'admin' || role === 'vendor') && ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin') {
    throw new ApiError(403, 'Only owners and admins can invite privileged organisation roles')
  }
  const invite = found(dbData(await supabase.from('org_invites').insert({
    email: email(body.email, 'email'), role, org_id: orgId, invited_by: ctx.user.id,
  }).select('*').single()), 'Invite')
  await logAudit({ orgId, userId: ctx.user.id, action: 'org.invite.created', entity: 'org_invite', entityId: invite.id })
  return json(invite, 201)
})

export const DELETE = api(async (request: Request) => {
  const result = await requirePermission('team.invite')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  const inviteId = uuid((await bodyObject(request)).inviteId, 'inviteId')
  found(dbData(await supabase.from('org_invites').delete().eq('id', inviteId).eq('org_id', orgId)
    .is('accepted_at', null).select('id').maybeSingle()), 'Invite')
  await logAudit({ orgId, userId: ctx.user.id, action: 'org.invite.revoked', entity: 'org_invite', entityId: inviteId })
  return json({ ok: true })
})
