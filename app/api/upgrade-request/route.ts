import { logAudit, requireAuth } from '@/lib/auth'
import { SUBSCRIPTION_TIERS } from '@/lib/permissions'
import { api, bodyObject, json } from '@/lib/workspace-api'

// Logs an upgrade request in the audit trail so platform admins can action
// it (activate the plan after payment). Payment gateway wiring comes later.
export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const body = await bodyObject(request).catch(() => ({} as Record<string, unknown>))
  const plan = SUBSCRIPTION_TIERS.find((t) => t === body.plan && t !== 'free') ?? 'pro'
  await logAudit({
    orgId: ctx.activeOrgId,
    userId: ctx.user.id,
    action: 'upgrade.requested',
    entity: 'subscription',
    entityId: ctx.activeOrgId ?? ctx.user.id,
    meta: { plan, workspace: ctx.activeOrgId ? 'organisation' : 'personal', email: ctx.user.email },
  })
  return json({ ok: true })
})
