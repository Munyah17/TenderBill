import { requireAuth } from '@/lib/auth'
import {
  adminDb,
  INTEGRATION_KINDS,
  publicIntegration,
  requireIntegrationManager,
  requireOrgWorkspace,
  validWebhookUrl,
  type OrgIntegrationRow,
} from '@/lib/integrations'
import { api, ApiError, bodyObject, dbData, json, oneOf, requiredText } from '@/lib/workspace-api'

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const orgId = requireOrgWorkspace(ctx)
  const rows = dbData(await adminDb().from('org_integrations')
    .select('*')
    .eq('org_id', orgId)
    .order('created_at', { ascending: true })) as OrgIntegrationRow[]
  return json(rows.map(publicIntegration))
})

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const orgId = requireOrgWorkspace(ctx)
  requireIntegrationManager(ctx)
  const body = await bodyObject(request)
  const kind = oneOf(INTEGRATION_KINDS)(body.kind, 'kind')
  const name = requiredText(body.name, 'name')
  if (name.length > 120) throw new ApiError(400, 'name is too long')
  const webhook_url = validWebhookUrl(body.webhook_url, 'webhook_url')

  const row = dbData(await adminDb().from('org_integrations').insert({
    org_id: orgId,
    kind,
    name,
    webhook_url,
    relay_messages: body.relay_messages === false ? false : true,
    created_by: ctx.user.id,
  }).select('*').single()) as OrgIntegrationRow
  return json(publicIntegration(row), 201)
})
