import { logAudit, requireAuth } from '@/lib/auth'
import { api, ApiError, bodyObject, dbData, found, json, uuid } from '@/lib/workspace-api'

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const inviteId = uuid((await bodyObject(request)).inviteId, 'inviteId')
  const invite = found(dbData(await supabase.from('org_invites').select('org_id, email').eq('id', inviteId)
    .is('accepted_at', null).maybeSingle()), 'Invite')
  if (invite.email.toLowerCase() !== ctx.user.email.toLowerCase()) throw new ApiError(404, 'Invite not found')
  const membership = dbData(await supabase.from('org_members').select('user_id').eq('org_id', invite.org_id)
    .eq('user_id', ctx.user.id).maybeSingle())
  if (membership) throw new ApiError(409, 'You already belong to this organisation')
  dbData(await supabase.rpc('accept_invite', { _invite: inviteId }))
  await logAudit({ orgId: invite.org_id, userId: ctx.user.id, action: 'org.invite.accepted', entity: 'org_invite', entityId: inviteId })
  return json({ ok: true })
})
