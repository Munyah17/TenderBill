import { logAudit, requireAuth } from '@/lib/auth'
import { isPlatformPermission, PERMISSIONS } from '@/lib/permissions'
import { ORG_ROLES } from '@/lib/workspace'
import { activeOrg, api, ApiError, bodyObject, dbData, flag, json, oneOf } from '@/lib/workspace-api'

export const PUT = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const orgId = activeOrg(ctx)
  if (ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin') throw new ApiError(403, 'Permission denied')
  const body = await bodyObject(request)
  const role = oneOf(ORG_ROLES)(body.role, 'role')
  if (role === 'owner') throw new ApiError(400, 'The owner role is not configurable')
  const permission = oneOf(PERMISSIONS)(body.permission, 'permission')
  if (isPlatformPermission(permission)) throw new ApiError(400, 'Platform permissions cannot be overridden')
  const allowed = body.allowed === null ? null : flag(body.allowed, 'allowed')
  if (allowed === null) {
    dbData(await supabase.from('org_role_permissions').delete().eq('org_id', orgId).eq('role', role).eq('permission', permission))
  } else {
    dbData(await supabase.from('org_role_permissions').upsert({ org_id: orgId, role, permission, allowed }, { onConflict: 'org_id,role,permission' }))
  }
  await logAudit({ orgId, userId: ctx.user.id, action: 'org.permission.updated', entity: 'org_role_permissions', entityId: `${role}:${permission}`, meta: { allowed } })
  return json({ ok: true })
})
