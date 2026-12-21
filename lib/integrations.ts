import { createAdminClient } from '@/lib/supabase/admin'
import { hasPermission, type AuthContext } from '@/lib/permissions'
import { ApiError, requiredText } from '@/lib/workspace-api'
import type { IntegrationKind, OrgIntegrationRow } from '@/lib/integration-kinds'

export { INTEGRATION_KINDS, INTEGRATION_LABELS, type IntegrationKind, type OrgIntegrationRow } from '@/lib/integration-kinds'

// Outbound integrations: an organisation pastes an incoming-webhook URL from
// Slack, Teams, Discord or any tool that accepts one, and workspace events are
// relayed there. webhook_url is secret material — never return it to clients.

export function adminDb() {
  const client = createAdminClient()
  if (!client) throw new Error('Supabase is not configured')
  return client
}

// Integrations and org chat are Enterprise extras: they need an active
// organisation workspace on a paid plan. Viewing is open to org members;
// managing needs team.manage (owner/admin by default).
export function requireOrgWorkspace(ctx: AuthContext): string {
  if (!ctx.activeOrgId || !ctx.orgRole) {
    throw new ApiError(403, 'This feature needs an organisation workspace — create or join one first')
  }
  if (!ctx.orgPlan || ctx.orgPlan === 'free') {
    throw new ApiError(402, 'This is an Enterprise feature — upgrade your organisation to use it')
  }
  return ctx.activeOrgId
}

export function requireIntegrationManager(ctx: AuthContext) {
  if (!hasPermission(ctx, 'team.manage')) {
    throw new ApiError(403, 'Only members who can manage the team can change integrations')
  }
}

export function validWebhookUrl(value: unknown, key: string): string {
  const url = requiredText(value, key)
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new ApiError(400, 'webhook_url must be a valid https URL (Slack/Teams/Discord incoming webhook)')
  }
  if (parsed.protocol !== 'https:' || url.length > 500) {
    throw new ApiError(400, 'webhook_url must be a valid https URL (Slack/Teams/Discord incoming webhook)')
  }
  return url
}

// What the API may return — the raw URL stays server-side.
export function publicIntegration(row: OrgIntegrationRow) {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    webhook_hint: maskWebhook(row.webhook_url),
    relay_messages: row.relay_messages,
    is_active: row.is_active,
    created_at: row.created_at,
  }
}

export function maskWebhook(url: string): string {
  try {
    const u = new URL(url)
    const tail = url.slice(-4)
    return `${u.host}/…${tail}`
  } catch {
    return '…'
  }
}

type ChatPayload = {
  sender_name: string
  sender_email: string
  org_name: string
  body: string
}

// Format a chat relay payload for each provider. Slack and generic webhooks
// take {text}; Discord takes {content}; Teams connectors take {text} too.
function chatPayloadFor(kind: IntegrationKind, p: ChatPayload) {
  const text = `*${p.sender_name}* (${p.org_name}): ${p.body}`
  switch (kind) {
    case 'discord':
      return { content: `**${p.sender_name}** (${p.org_name}): ${p.body}` }
    case 'webhook':
      return {
        event: 'org.message',
        org: p.org_name,
        sender: { name: p.sender_name, email: p.sender_email },
        text: p.body,
        posted_at: new Date().toISOString(),
      }
    default:
      return { text }
  }
}

async function postWebhook(url: string, payload: unknown) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
}

// Fire-and-forget relay of an org chat message to all active integrations with
// relay_messages enabled. Failures are swallowed — chat must never block on a
// third-party webhook.
export async function relayChatMessage(orgId: string, payload: ChatPayload) {
  try {
    const { data } = await adminDb().from('org_integrations')
      .select('id, kind, webhook_url')
      .eq('org_id', orgId)
      .eq('is_active', true)
      .eq('relay_messages', true)
    for (const row of data ?? []) {
      try {
        await postWebhook(row.webhook_url, chatPayloadFor(row.kind, payload))
      } catch { /* third-party delivery is best-effort */ }
    }
  } catch { /* integrations are best-effort */ }
}

export async function sendTestMessage(integration: OrgIntegrationRow, orgName: string) {
  const payload = integration.kind === 'webhook'
    ? { event: 'integration.test', org: orgName, text: 'Tender Bill integration test — connection works.', posted_at: new Date().toISOString() }
    : integration.kind === 'discord'
      ? { content: `**Tender Bill** connected for **${orgName}** — workspace events will appear here.` }
      : { text: `*Tender Bill* connected for *${orgName}* — workspace events will appear here.` }
  await postWebhook(integration.webhook_url, payload)
}
