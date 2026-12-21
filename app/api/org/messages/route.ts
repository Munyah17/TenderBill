import { requireAuth } from '@/lib/auth'
import { adminDb, relayChatMessage, requireOrgWorkspace } from '@/lib/integrations'
import { api, ApiError, bodyObject, dbData, json, requiredText } from '@/lib/workspace-api'

const MESSAGES_LIMIT = 80
const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60_000
const requestWindows = new Map<string, { count: number; resetAt: number }>()

function rateLimit(userId: string) {
  const now = Date.now()
  const entry = requestWindows.get(userId)
  if (!entry || entry.resetAt <= now) {
    requestWindows.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return
  }
  entry.count++
  if (entry.count > RATE_LIMIT) throw new ApiError(429, 'Slow down — too many messages')
}

type MessageRow = { id: string; user_id: string; body: string; created_at: string }

async function loadMessages(orgId: string): Promise<MessageRow[]> {
  const rows = dbData(await adminDb().from('org_messages')
    .select('id, user_id, body, created_at')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .limit(MESSAGES_LIMIT)) as MessageRow[]
  return rows.reverse()
}

async function senderNames(userIds: string[]): Promise<Record<string, string>> {
  if (!userIds.length) return {}
  const rows = dbData(await adminDb().from('profiles')
    .select('id, full_name, email')
    .in('id', userIds)) as { id: string; full_name: string | null; email: string }[]
  return Object.fromEntries(rows.map((p) => [p.id, p.full_name || p.email]))
}

async function payload(orgId: string) {
  const messages = await loadMessages(orgId)
  const names = await senderNames([...new Set(messages.map((m) => m.user_id))])
  return messages.map((m) => ({
    id: m.id,
    user_id: m.user_id,
    sender_name: names[m.user_id] ?? 'Member',
    body: m.body,
    created_at: m.created_at,
  }))
}

export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const orgId = requireOrgWorkspace(result.ctx)
  return json(await payload(orgId))
})

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const orgId = requireOrgWorkspace(ctx)
  rateLimit(ctx.user.id)
  const body = await bodyObject(request)
  const message = requiredText(body.body, 'body')
  if (message.length > 2000) throw new ApiError(400, 'Messages are limited to 2,000 characters')

  dbData(await adminDb().from('org_messages').insert({
    org_id: orgId,
    user_id: ctx.user.id,
    body: message,
  }).select('id').single())

  void relayChatMessage(orgId, {
    sender_name: ctx.user.fullName || ctx.user.email,
    sender_email: ctx.user.email,
    org_name: ctx.memberships.find((m) => m.orgId === orgId)?.orgName ?? 'Workspace',
    body: message,
  })
  return json(await payload(orgId), 201)
})
