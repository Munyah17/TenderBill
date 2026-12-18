import 'server-only'

import { type SignedInAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { BID_STATUSES, type BidStatus } from '@/lib/workspace'
import { ApiError, dbData, found, nullable, oneOf, scopeWorkspace, text, uuid, type UserClient } from '@/lib/workspace-api'

function objectOrArray(value: unknown, name: string) {
  if (value === null || typeof value !== 'object') throw new ApiError(400, `${name} must be a JSON object or list`)
  return value
}

export const bidFields = {
  tender_title: text, tender_entity: text, tender_closing: text, status: oneOf(BID_STATUSES),
  currency: text, notes: text, prices: objectOrArray, checklist: objectOrArray,
}

export const bidUpdateFields = { ...bidFields, assigned_to: nullable(uuid) }

export function checkBidStatus(ctx: SignedInAuth, status: BidStatus | undefined, current?: BidStatus) {
  if (status === current) return
  if ((status === 'approved' && !hasPermission(ctx, 'bids.approve')) ||
      (status === 'submitted' && !hasPermission(ctx, 'bids.submit'))) {
    throw new ApiError(403, `You cannot mark a bid as ${status}`)
  }
}

export async function checkAssignee(ctx: SignedInAuth, supabase: UserClient, assignee?: string | null) {
  if (!assignee || assignee === ctx.user.id) return
  if (!ctx.activeOrgId) throw new ApiError(400, 'Assignees must belong to the active workspace')
  const member = dbData(await supabase.from('org_members').select('user_id').eq('org_id', ctx.activeOrgId)
    .eq('user_id', assignee).maybeSingle())
  if (!member) throw new ApiError(400, 'Assignees must belong to the active organisation')
}

type BidAccess = { id: string; status: BidStatus; assigned_to: string | null; created_by: string }

export async function workspaceBid(supabase: UserClient, ctx: SignedInAuth, bidId: string): Promise<BidAccess> {
  const query = supabase.from('bids').select('id, status, assigned_to, created_by').eq('id', bidId)
  const result = await scopeWorkspace(query, ctx).maybeSingle().overrideTypes<BidAccess, { merge: false }>()
  return found(dbData(result), 'Bid')
}
