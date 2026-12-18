import { logAudit, requireAuth } from '@/lib/auth'
import { api, json } from '@/lib/workspace-api'

// Logs a Pro upgrade request in the audit trail so platform admins can action
// it (activate the plan after payment). Payment gateway wiring comes later.
export const POST = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  await logAudit({
    orgId: ctx.activeOrgId,
    userId: ctx.user.id,
    action: 'upgrade.requested',
    entity: 'subscription',
    entityId: ctx.activeOrgId ?? ctx.user.id,
    meta: { workspace: ctx.activeOrgId ? 'organisation' : 'personal', email: ctx.user.email },
  })
  return json({ ok: true })
})
