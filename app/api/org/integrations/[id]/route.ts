import { requireAuth } from '@/lib/auth'
import {
  adminDb,
  publicIntegration,
  requireIntegrationManager,
  requireOrgWorkspace,
  sendTestMessage,
  validWebhookUrl,
  type OrgIntegrationRow,
} from '@/lib/integrations'
import type { AuthContext } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, flag, found, json, text, uuid, type IdContext } from '@/lib/workspace-api'

async function loadIntegration(ctx: AuthContext, id: string): Promise<OrgIntegrationRow> {
  const orgId = requireOrgWorkspace(ctx)
  return found(dbData(await adminDb().from('org_integrations')
    .select('*')
    .eq('id', id)
    .eq('org_id', orgId)
    .maybeSingle()), 'Integration') as OrgIntegrationRow
}

// PATCH — toggle active/relay, rename, or rotate the webhook URL.
// { test: true } instead sends a live test message to the webhook.
export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  requireIntegrationManager(ctx)
  const id = uuid((await params).id, 'id')
  const body = await bodyObject(request)
  const row = await loadIntegration(ctx, id)

  if (body.test === true) {
    const orgName = ctx.memberships.find((m) => m.orgId === row.org_id)?.orgName ?? 'Workspace'
    try {
      await sendTestMessage(row, orgName)
    } catch {
      throw new ApiError(502, 'The webhook endpoint did not respond — check the URL')
    }
    return json({ ok: true })
  }

  const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (body.is_active !== undefined) update.is_active = flag(body.is_active, 'is_active')
  if (body.relay_messages !== undefined) update.relay_messages = flag(body.relay_messages, 'relay_messages')
  if (body.name !== undefined) {
    const name = text(body.name, 'name')
    if (!name || name.length > 120) throw new ApiError(400, 'name must be 1–120 characters')
    update.name = name
  }
  if (body.webhook_url !== undefined) update.webhook_url = validWebhookUrl(body.webhook_url, 'webhook_url')

  const saved = dbData(await adminDb().from('org_integrations')
    .update(update)
    .eq('id', id)
    .select('*')
    .single()) as OrgIntegrationRow
  return json(publicIntegration(saved))
})

export const DELETE = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  requireIntegrationManager(ctx)
  const id = uuid((await params).id, 'id')
  await loadIntegration(ctx, id)
  dbData(await adminDb().from('org_integrations').delete().eq('id', id))
  return json({ ok: true })
})
