import { API_KEY_SCOPES, generateApiKey, type ApiKeyScope } from '@/lib/api-keys'
import { logAudit, requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, found, json, requiredText } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

const PUBLIC_COLUMNS = 'id, user_id, org_id, name, prefix, scopes, last_used_at, revoked_at, created_at'

function validScopes(value: unknown): ApiKeyScope[] {
  if (value === undefined) return ['read']
  if (!Array.isArray(value)) throw new ApiError(400, 'scopes must be a list')
  const scopes = [...new Set(value)]
  if (!scopes.length || scopes.some((scope) => !API_KEY_SCOPES.includes(scope as ApiKeyScope))) {
    throw new ApiError(400, 'scopes may only contain read and write')
  }
  return scopes as ApiKeyScope[]
}

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  let query = supabase.from('api_keys').select(PUBLIC_COLUMNS)
  query = ctx.activeOrgId ? query.eq('org_id', ctx.activeOrgId) : query.eq('user_id', ctx.user.id).is('org_id', null)
  if (ctx.activeOrgId && ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin' && !ctx.platformRole) {
    throw new ApiError(403, 'Only organisation admins can view API keys')
  }
  return json(dbData(await query.order('created_at', { ascending: false })) ?? [])
})

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!isPro(ctx)) throw new ApiError(402, 'API integrations are a paid feature — upgrade to create API keys')
  if (ctx.activeOrgId && ctx.orgRole !== 'owner' && ctx.orgRole !== 'admin' && !ctx.platformRole) {
    throw new ApiError(403, 'Only organisation admins can create API keys')
  }
  const body = await bodyObject(request)
  const name = requiredText(body.name, 'name')
  if (name.length > 80) throw new ApiError(400, 'name must be 80 characters or fewer')
  const scopes = validScopes(body.scopes)
  if (!ctx.activeOrgId && scopes.includes('write')) {
    throw new ApiError(400, 'write scope requires an organisation-scoped key')
  }
  const generated = generateApiKey()
  const row = found(dbData(await supabase.from('api_keys').insert({
    user_id: ctx.user.id,
    org_id: ctx.activeOrgId,
    name,
    prefix: generated.prefix,
    key_hash: generated.hash,
    scopes,
  }).select(PUBLIC_COLUMNS).single()), 'API key')
  await logAudit({
    orgId: ctx.activeOrgId,
    userId: ctx.user.id,
    action: 'api_key.created',
    entity: 'api_key',
    entityId: row.id,
    meta: { prefix: generated.prefix, scopes },
  })
  return json({ key: row, secret: generated.secret }, 201)
})
