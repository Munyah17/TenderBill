import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { hasPermission, SUBSCRIPTION_TIERS } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { ADMIN_CONSOLE_PERMS, PLATFORM_ROLES } from '@/lib/workspace'
import { api, ApiError, bodyObject, dbData, fields, flag, found, json, nonempty, oneOf, text, uuid } from '@/lib/workspace-api'

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!ADMIN_CONSOLE_PERMS.some((permission) => hasPermission(ctx, permission))) throw new ApiError(403, 'Access restricted')
  const client = createAdminClient() ?? supabase

  const [users, organizations, syncRuns, auditLogs, managedRequests, consultants, userDevices] = await Promise.all([
    hasPermission(ctx, 'admin.users') ? client.from('profiles').select('*').order('created_at', { ascending: false }) : null,
    hasPermission(ctx, 'admin.orgs') ? client.from('organizations').select('*').order('created_at', { ascending: false }) : null,
    hasPermission(ctx, 'admin.sync') || hasPermission(ctx, 'tenderdata.manage')
      ? client.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(25) : null,
    hasPermission(ctx, 'admin.audit') ? client.from('audit_log').select('*').order('created_at', { ascending: false }).limit(50) : null,
    hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
      ? client.from('managed_requests').select('*').order('created_at', { ascending: false }).limit(50) : null,
    hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
      ? client.from('consultant_profiles').select('*').order('created_at', { ascending: false }).limit(50) : null,
    hasPermission(ctx, 'admin.users')
      ? client.from('user_devices').select('*').order('last_seen', { ascending: false }) : null,
  ])
  return json({
    ...(users && { users: dbData(users) ?? [] }),
    ...(organizations && { organizations: dbData(organizations) ?? [] }),
    ...(syncRuns && { syncRuns: dbData(syncRuns) ?? [] }),
    ...(auditLogs && { auditLogs: dbData(auditLogs) ?? [] }),
    ...(managedRequests && { managedRequests: dbData(managedRequests) ?? [] }),
    ...(consultants && { consultants: dbData(consultants) ?? [] }),
    ...(userDevices && { userDevices: dbData(userDevices) ?? [] }),
  })
})

export const PATCH = api(async (request: Request) => {
  const body = await bodyObject(request)
  const action = oneOf(['update_user', 'update_org', 'revoke_devices'] as const)(body.action, 'action')
  const result = await requirePermission(action === 'update_org' ? 'admin.orgs' : 'admin.users')
  if (!result.ok) return result.response
  const { ctx } = result
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')
  const updated_at = new Date().toISOString()

  if (action === 'revoke_devices') {
    const id = uuid(body.userId, 'userId')
    const deviceKey = body.device_key == null ? null : text(body.device_key, 'device_key')
    let query = client.from('user_devices').delete().eq('user_id', id)
    query = deviceKey ? query.eq('device_key', deviceKey) : query
    const { error } = await query
    if (error) throw new ApiError(502, 'Could not complete the database request')
    await logAudit({
      userId: ctx.user.id, action: 'admin.devices.revoked', entity: 'user_devices', entityId: id,
      meta: { device_key: deviceKey ?? 'all' },
    })
    return json({ ok: true })
  }

  if (action === 'update_org') {
    const id = uuid(body.orgId, 'orgId')
    const update = nonempty(fields(body, {
      is_active: flag,
      subscription_tier: (value, key) => oneOf(SUBSCRIPTION_TIERS)(value, key),
    }))
    const org = found(dbData(await client.from('organizations').update({ ...update, updated_at })
      .eq('id', id).select('*').maybeSingle()), 'Organisation')
    await logAudit({ orgId: id, userId: ctx.user.id, action: 'admin.org.updated', entity: 'organization', entityId: id, meta: update })
    return json(org)
  }

  const id = uuid(body.userId, 'userId')
  const update = nonempty(fields(body, {
    platform_role: (value, key) => value === null ? null : oneOf(PLATFORM_ROLES)(value, key),
    subscription_tier: (value, key) => oneOf(SUBSCRIPTION_TIERS)(value, key),
    is_active: flag,
  }))
  if (ctx.user.id === id && (update.is_active === false ||
      (ctx.platformRole === 'super_admin' && update.platform_role !== undefined && update.platform_role !== 'super_admin'))) {
    throw new ApiError(403, 'You cannot deactivate yourself or remove your own super administrator role')
  }
  const current = found(dbData(await client.from('profiles').select('platform_role').eq('id', id).maybeSingle()), 'User')
  // Staff roles are provisioned by owners only: a platform_admin may update a
  // user's plan/status but can never create, change or remove platform roles.
  if (ctx.platformRole !== 'super_admin' &&
      (current.platform_role !== null || (update.platform_role !== undefined && update.platform_role !== null))) {
    throw new ApiError(403, 'Only a super administrator can manage staff roles')
  }
  let query = client.from('profiles').update({ ...update, updated_at }).eq('id', id)
  query = current.platform_role === null ? query.is('platform_role', null) : query.eq('platform_role', current.platform_role)
  const user = dbData(await query.select('*').maybeSingle())
  if (!user) throw new ApiError(409, 'The user role changed. Refresh and try again.')
  await logAudit({ userId: ctx.user.id, action: 'admin.user.updated', entity: 'profile', entityId: id, meta: update })
  return json(user)
})
