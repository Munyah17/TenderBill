import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { api, ApiError, dbData, found, json, uuid, type IdContext } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

const PUBLIC_COLUMNS = 'id, user_id, org_id, name, prefix, scopes, last_used_at, revoked_at, created_at'

type ApiKeyRow = { id: string; user_id: string; org_id: string | null; revoked_at: string | null }

// Revocation is permanent: create a replacement key instead of unrevoking.
export const DELETE = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')
  const key = found(dbData(await supabase.from('api_keys')
    .select('id, user_id, org_id, revoked_at')
    .eq('id', id)
    .maybeSingle()) as ApiKeyRow | null, 'API key')
  const orgAdmin = key.org_id !== null && ctx.memberships.some((m) => m.orgId === key.org_id && (m.role === 'owner' || m.role === 'admin'))
  const staff = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
  if (key.user_id !== ctx.user.id && !orgAdmin && !staff) throw new ApiError(403, 'Permission denied')
  if (key.revoked_at) return json({ ok: true })
  const revoked = found(dbData(await supabase.from('api_keys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .select(PUBLIC_COLUMNS)
    .maybeSingle()), 'API key')
  await logAudit({
    orgId: key.org_id,
    userId: ctx.user.id,
    action: 'api_key.revoked',
    entity: 'api_key',
    entityId: id,
    meta: { prefix: revoked.prefix },
  })
  return json({ key: revoked })
})
