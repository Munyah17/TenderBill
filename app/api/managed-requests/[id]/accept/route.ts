import { logAudit, requireAuth } from '@/lib/auth'
import {
  adminDb,
  engagementAgreementFor,
  engagementTermsText,
  MANAGED_AGREEMENT_VERSION,
  publicAgreement,
  recordEngagementAgreement,
  type ManagedRequestRow,
} from '@/lib/managed-agreements'
import { hasPermission } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, flag, found, json, requiredText, text, uuid, type IdContext } from '@/lib/workspace-api'

const RATE_LIMIT = 10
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
  if (entry.count > RATE_LIMIT) throw new ApiError(429, 'Too many agreement attempts — try again shortly')
}

type Ctx = {
  user: { id: string; email: string }
  activeOrgId: string | null
  orgRole: string | null
  consultantStatus: string | null
}

// Read through the service role so assigned consultants and support staff can
// also view the terms; authorization is enforced explicitly below. Only
// clients may sign (POST checks isClientActor).
async function loadRequest(id: string) {
  return found(dbData(await adminDb().from('managed_requests')
    .select('id, org_id, user_id, status, assigned_consultant, tender_id, tender_title, tender_entity, tender_closing, success_fee_pct, quote_notes')
    .eq('id', id)
    .maybeSingle()), 'Managed request') as ManagedRequestRow & { assigned_consultant: string | null }
}

function isClientActor(row: { org_id: string | null; user_id: string }, ctx: Ctx) {
  return row.user_id === ctx.user.id
    || (row.org_id !== null && row.org_id === ctx.activeOrgId && (ctx.orgRole === 'owner' || ctx.orgRole === 'admin'))
}

// GET — the exact agreement text that will be stored verbatim on signature,
// plus any existing signed record for this engagement.
export const GET = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const id = uuid((await params).id, 'id')
  const row = await loadRequest(id)
  const staff = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
  const isAssignee = row.assigned_consultant === ctx.user.id && ctx.consultantStatus === 'verified'
  if (!staff && !isAssignee && !isClientActor(row, ctx)) throw new ApiError(403, 'Permission denied')

  const agreement = await engagementAgreementFor(id)
  return json({
    version: MANAGED_AGREEMENT_VERSION,
    terms: engagementTermsText(row),
    requires_signature: row.status === 'quoted',
    agreement: agreement ? publicAgreement(agreement) : null,
  })
})

// POST — records the signed agreement, then marks the quote accepted. The
// agreement row is inserted first: if anything later fails we keep the
// signature evidence and the client can safely retry.
export const POST = api(async (request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  rateLimit(ctx.user.id)
  const id = uuid((await params).id, 'id')
  const row = await loadRequest(id)

  if (!isClientActor(row, ctx)) {
    throw new ApiError(403, 'Only the requesting workspace can sign and accept a quote')
  }
  if (row.status === 'accepted') {
    const existing = await engagementAgreementFor(id)
    if (existing) return json({ ok: true, already_signed: true, agreement: publicAgreement(existing) })
  }
  if (row.status !== 'quoted') throw new ApiError(409, 'Only a quoted request can be signed and accepted')

  const body = await bodyObject(request)
  const signerName = requiredText(body.signer_name, 'signer_name')
  if (signerName.length > 160) throw new ApiError(400, 'signer_name is too long')
  const signerCapacity = text(body.signer_capacity ?? '', 'signer_capacity')
  if (row.org_id !== null && !signerCapacity) {
    throw new ApiError(400, 'State your capacity in the organisation (e.g. Director) — it is required to bind the organisation')
  }
  for (const key of ['confirm_read', 'confirm_fee', 'confirm_authority'] as const) {
    if (!flag(body[key], key)) throw new ApiError(400, `You must confirm: ${key.replaceAll('_', ' ')}`)
  }
  if (!ctx.user.email) throw new ApiError(409, 'Your account needs an email address before you can sign agreements')

  const agreement = await recordEngagementAgreement({
    request,
    managedRequest: row,
    orgId: row.org_id,
    userId: ctx.user.id,
    email: ctx.user.email,
    signerName,
    signerCapacity,
  })

  const saved = found(dbData(await supabase.from('managed_requests')
    .update({ status: 'accepted', updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .maybeSingle()), 'Managed request')

  await logAudit({
    orgId: row.org_id,
    userId: ctx.user.id,
    action: 'managed.agreement_signed',
    entity: 'managed_request',
    entityId: id,
    meta: {
      agreement_id: agreement.id,
      agreement_version: agreement.agreement_version,
      terms_sha256: agreement.terms_sha256,
      signer_capacity: agreement.signer_capacity,
      success_fee_pct: row.success_fee_pct,
    },
  })
  return json({ ok: true, request: saved, agreement: publicAgreement(agreement) }, 201)
})
