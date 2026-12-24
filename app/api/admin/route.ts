import { logAudit, requireAuth, requirePermission } from '@/lib/auth'
import { hasPermission, SUBSCRIPTION_TIERS } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { ADMIN_CONSOLE_PERMS } from '@/lib/workspace'
import { api, ApiError, bodyObject, dbData, fields, flag, found, json, nonempty, oneOf, uuid } from '@/lib/workspace-api'

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!ADMIN_CONSOLE_PERMS.some((permission) => hasPermission(ctx, permission))) throw new ApiError(403, 'Access restricted')
  const client = createAdminClient() ?? supabase

  const [organizations, syncRuns, auditLogs, managedRequests, consultants] = await Promise.all([
    hasPermission(ctx, 'admin.orgs') ? client.from('organizations').select('*').order('created_at', { ascending: false }) : null,
    hasPermission(ctx, 'admin.sync') || hasPermission(ctx, 'tenderdata.manage')
      ? client.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(25) : null,
    hasPermission(ctx, 'admin.audit') ? client.from('audit_log').select('*').order('created_at', { ascending: false }).limit(50) : null,
    hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
      ? client.from('managed_requests').select('*').order('created_at', { ascending: false }).limit(50) : null,
    hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
      ? client.from('consultant_profiles').select('*').order('created_at', { ascending: false }).limit(50) : null,
  ])
  return json({
    ...(organizations && { organizations: dbData(organizations) ?? [] }),
    ...(syncRuns && { syncRuns: dbData(syncRuns) ?? [] }),
    ...(auditLogs && { auditLogs: dbData(auditLogs) ?? [] }),
    ...(managedRequests && { managedRequests: dbData(managedRequests) ?? [] }),
    ...(consultants && { consultants: dbData(consultants) ?? [] }),
  })
})

export const PATCH = api(async (request: Request) => {
  const body = await bodyObject(request)
  const action = oneOf(['update_org'] as const)(body.action, 'action')
  const result = await requirePermission('admin.orgs')
  if (!result.ok) return result.response
  const { ctx } = result
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const id = uuid(body.orgId, 'orgId')
  const update = nonempty(fields(body, {
    is_active: flag,
    subscription_tier: (value, key) => oneOf(SUBSCRIPTION_TIERS)(value, key),
  }))
  const org = found(dbData(await client.from('organizations').update({ ...update, updated_at: new Date().toISOString() })
    .eq('id', id).select('*').maybeSingle()), 'Organisation')
  await logAudit({ orgId: id, userId: ctx.user.id, action: 'admin.org.updated', entity: 'organization', entityId: id, meta: update })
  return json(org)
})
