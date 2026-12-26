import { logAudit, requirePermission } from '@/lib/auth'
import { SUBSCRIPTION_TIERS } from '@/lib/permissions'
import { createAdminClient } from '@/lib/supabase/admin'
import { ORG_ROLES, PLATFORM_ROLES } from '@/lib/workspace'
import { api, ApiError, bodyObject, date, dbData, fields, flag, found, json, nonempty, nullable, oneOf, text, uuid } from '@/lib/workspace-api'

const BID_STATUSES = ['draft', 'preparing', 'in_review', 'pending_approval', 'approved', 'submitted', 'awarded', 'unsuccessful', 'withdrawn'] as const
const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded', 'cancelled'] as const
const ACCOUNT_TYPES = ['individual', 'business'] as const

function adminClient() {
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')
  return client
}

async function targetUserId(params: Promise<{ id: string }>) {
  const { id } = await params
  return uuid(id, 'id')
}

// Full user dossier for the user-management console — service-role reads
// across every table the user touches. Secrets are never returned (API key
// material is hash-only and excluded entirely).
export const GET = api(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = await targetUserId(params)
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const client = adminClient()

  const [profile, memberships, organizations, devices, bids, documents, managedRequests, payments, follows, savedSearches, generatedDocs, apiKeys, notifications, audit, consultant] = await Promise.all([
    client.from('profiles').select('*').eq('id', id).maybeSingle(),
    client.from('org_members').select('org_id,role,created_at,organizations(id,name,kind,subscription_tier,employee_count)').eq('user_id', id),
    client.from('organizations').select('id,name').eq('is_active', true).order('name').limit(300),
    client.from('user_devices').select('*').eq('user_id', id).order('last_seen', { ascending: false }),
    client.from('bids').select('id,org_id,tender_id,tender_title,tender_entity,tender_closing,status,currency,assigned_to,created_by,created_at,updated_at').eq('user_id', id).order('updated_at', { ascending: false }).limit(50),
    client.from('documents').select('id,doc_type,name,reference,issued_on,expires_on,file_name,file_size,created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    client.from('managed_requests').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    client.from('payments').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    client.from('followed_tenders').select('*').eq('user_id', id).limit(100),
    client.from('saved_searches').select('*').eq('user_id', id).limit(50),
    client.from('generated_docs').select('id,org_id,kind,title,created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(50),
    client.from('api_keys').select('id,org_id,name,prefix,scopes,last_used_at,revoked_at,created_at').eq('user_id', id).order('created_at', { ascending: false }),
    client.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', id),
    client.from('audit_log').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(30),
    client.from('consultant_profiles').select('*').eq('user_id', id).maybeSingle(),
  ])

  const user = found(dbData(profile), 'User')

  // Auth-layer credentials (last sign-in, email confirmation, providers) —
  // available through the service-role admin API only.
  let authInfo: { last_sign_in_at: string | null; email_confirmed_at: string | null; providers: string[] } | null = null
  try {
    const { data } = await client.auth.admin.getUserById(id)
    if (data?.user) {
      authInfo = {
        last_sign_in_at: data.user.last_sign_in_at ?? null,
        email_confirmed_at: data.user.email_confirmed_at ?? null,
        providers: (data.user.app_metadata?.providers as string[] | undefined) ?? [],
      }
    }
  } catch {
    authInfo = null
  }

  return json({
    user,
    authInfo,
    memberships: dbData(memberships) ?? [],
    organizations: dbData(organizations) ?? [],
    devices: dbData(devices) ?? [],
    bids: dbData(bids) ?? [],
    documents: dbData(documents) ?? [],
    managedRequests: dbData(managedRequests) ?? [],
    payments: dbData(payments) ?? [],
    follows: dbData(follows) ?? [],
    savedSearches: dbData(savedSearches) ?? [],
    generatedDocs: dbData(generatedDocs) ?? [],
    apiKeys: dbData(apiKeys) ?? [],
    notificationCount: notifications.count ?? 0,
    auditLog: dbData(audit) ?? [],
    consultant: dbData(consultant),
  })
})

// Manual overrides — everything a super admin can fix on a user's behalf.
// Every action is audited.
export const PATCH = api(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = await targetUserId(params)
  const body = await bodyObject(request)
  const action = oneOf([
    'update_profile', 'update_membership', 'revoke_devices', 'update_payment',
    'update_bid', 'revoke_api_key', 'send_recovery', 'update_consultant', 'record_payment',
  ] as const)(body.action, 'action')
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const { ctx } = result
  const client = adminClient()
  const now = new Date().toISOString()

  if (action === 'update_profile') {
    const update = nonempty(fields(body, {
      full_name: (v, k) => text(v, k),
      username: (v, k) => (v === '' || v === null ? null : text(v, k)),
      account_type: oneOf(ACCOUNT_TYPES),
      subscription_tier: oneOf(SUBSCRIPTION_TIERS),
      subscription_expires_at: nullable((v, k) => date(v, k)),
      is_active: flag,
      platform_role: (v, k) => (v === null ? null : oneOf(PLATFORM_ROLES)(v, k)),
    }))
    if (ctx.user.id === id && (update.is_active === false ||
        (ctx.platformRole === 'super_admin' && update.platform_role !== undefined && update.platform_role !== 'super_admin'))) {
      throw new ApiError(403, 'You cannot deactivate yourself or remove your own super administrator role')
    }
    const current = found(dbData(await client.from('profiles').select('platform_role').eq('id', id).maybeSingle()), 'User')
    if (ctx.platformRole !== 'super_admin' &&
        (current.platform_role !== null || (update.platform_role !== undefined && update.platform_role !== null))) {
      throw new ApiError(403, 'Only a super administrator can manage staff roles')
    }
    let query = client.from('profiles').update({ ...update, updated_at: now }).eq('id', id)
    query = current.platform_role === null ? query.is('platform_role', null) : query.eq('platform_role', current.platform_role)
    const user = dbData(await query.select('*').maybeSingle())
    if (!user) throw new ApiError(409, 'The user role changed. Refresh and try again.')
    await logAudit({ userId: ctx.user.id, action: 'admin.user_profile.updated', entity: 'profile', entityId: id, meta: update })
    return json({ ok: true })
  }

  if (action === 'update_membership') {
    const orgId = uuid(body.orgId, 'orgId')
    const role = body.role === null || body.role === undefined ? null : oneOf(ORG_ROLES)(body.role, 'role')
    if (role === null) {
      const { error } = await client.from('org_members').delete().eq('org_id', orgId).eq('user_id', id)
      if (error) throw new ApiError(502, 'Could not remove the membership')
    } else {
      const { error } = await client.from('org_members').upsert({ org_id: orgId, user_id: id, role }, { onConflict: 'org_id,user_id' })
      if (error) throw new ApiError(502, 'Could not save the membership')
    }
    await logAudit({ orgId, userId: ctx.user.id, action: 'admin.membership.updated', entity: 'org_member', entityId: id, meta: { role } })
    return json({ ok: true })
  }

  if (action === 'revoke_devices') {
    const deviceKey = body.device_key == null ? null : text(body.device_key, 'device_key')
    let query = client.from('user_devices').delete().eq('user_id', id)
    query = deviceKey ? query.eq('device_key', deviceKey) : query
    const { error } = await query
    if (error) throw new ApiError(502, 'Could not revoke devices')
    await logAudit({ userId: ctx.user.id, action: 'admin.devices.revoked', entity: 'user_devices', entityId: id, meta: { device_key: deviceKey ?? 'all' } })
    return json({ ok: true })
  }

  if (action === 'update_payment') {
    const paymentId = uuid(body.paymentId, 'paymentId')
    const status = oneOf(PAYMENT_STATUSES)(body.status, 'status')
    const payment = found(dbData(await client.from('payments').update({ status, updated_at: now })
      .eq('id', paymentId).eq('user_id', id).select('id,status,purpose').maybeSingle()), 'Payment')
    await logAudit({ userId: ctx.user.id, action: 'admin.payment.updated', entity: 'payment', entityId: paymentId, meta: { status, target_user: id } })
    return json(payment)
  }

  if (action === 'update_bid') {
    const bidId = uuid(body.bidId, 'bidId')
    const status = oneOf(BID_STATUSES)(body.status, 'status')
    const bid = found(dbData(await client.from('bids').update({ status, updated_at: now })
      .eq('id', bidId).eq('user_id', id).select('id,status').maybeSingle()), 'Bid')
    await logAudit({ userId: ctx.user.id, action: 'admin.bid.updated', entity: 'bid', entityId: bidId, meta: { status, target_user: id } })
    return json(bid)
  }

  if (action === 'revoke_api_key') {
    const keyId = uuid(body.keyId, 'keyId')
    const key = found(dbData(await client.from('api_keys').update({ revoked_at: now })
      .eq('id', keyId).eq('user_id', id).is('revoked_at', null).select('id').maybeSingle()), 'API key')
    await logAudit({ userId: ctx.user.id, action: 'admin.api_key.revoked', entity: 'api_key', entityId: keyId, meta: { target_user: id } })
    return json(key)
  }

  if (action === 'record_payment') {
    // Cash / bank-transfer sales: record a paid manual payment and apply its
    // effect immediately — plan activation or API-wallet credit.
    const purpose = oneOf(['pro', 'enterprise', 'api_topup'] as const)(body.purpose, 'purpose')
    const method = oneOf(['cash', 'bank_transfer', 'other'] as const)(body.method, 'method')
    const amountUsd = Number(body.amountUsd)
    if (!Number.isFinite(amountUsd) || amountUsd <= 0 || amountUsd > 10000) {
      throw new ApiError(400, 'amountUsd must be between 0 and 10,000')
    }
    const note = body.note == null || body.note === '' ? null : text(body.note, 'note').slice(0, 200)
    const reference = `manual-${crypto.randomUUID()}`
    let orgId: string | null = null
    if (purpose === 'enterprise') {
      orgId = uuid(body.orgId, 'orgId')
      found(dbData(await client.from('organizations').select('id').eq('id', orgId).maybeSingle()), 'Organisation')
    }

    const { error: payError } = await client.from('payments').insert({
      user_id: id,
      org_id: orgId,
      provider: 'manual',
      purpose,
      amount_usd: amountUsd,
      reference,
      status: 'paid',
      meta: { method, note, recorded_by: ctx.user.id },
    })
    if (payError) throw new ApiError(502, 'Could not record the payment')

    const expires = new Date(Date.now() + 31 * 86_400_000).toISOString()
    if (purpose === 'api_topup') {
      const { error: creditError } = await client.rpc('api_wallet_credit', {
        p_user: id, p_org: null, p_amount: amountUsd, p_reference: reference, p_kind: 'topup',
        p_meta: { provider: 'manual', method, note },
      })
      if (creditError) throw new ApiError(502, 'Payment recorded but the wallet credit failed — retry from API Billing')
    } else if (orgId) {
      const { error: orgError } = await client.from('organizations')
        .update({ subscription_tier: 'pro', subscription_expires_at: expires }).eq('id', orgId)
      if (orgError) throw new ApiError(502, 'Payment recorded but the plan update failed')
    } else {
      const { error: profileError } = await client.from('profiles')
        .update({ subscription_tier: 'pro', subscription_expires_at: expires, updated_at: now }).eq('id', id)
      if (profileError) throw new ApiError(502, 'Payment recorded but the plan update failed')
    }

    await logAudit({
      orgId, userId: ctx.user.id, action: 'admin.payment.recorded', entity: 'payment', entityId: reference,
      meta: { purpose, method, amount_usd: amountUsd, target_user: id },
    })
    return json({ ok: true, reference })
  }

  if (action === 'update_consultant') {
    const status = oneOf(['pending', 'verified', 'suspended'] as const)(body.status, 'status')
    const row = found(dbData(await client.from('consultant_profiles').update({ status })
      .eq('user_id', id).select('user_id,status').maybeSingle()), 'Consultant profile')
    await logAudit({ userId: ctx.user.id, action: 'admin.consultant.updated', entity: 'consultant_profile', entityId: id, meta: { status } })
    return json(row)
  }

  // send_recovery — generate a password-reset link the admin can pass to the
  // user (works even when the app's own reset email isn't configured).
  const profile = found(dbData(await client.from('profiles').select('email').eq('id', id).maybeSingle()), 'User')
  const { data, error } = await client.auth.admin.generateLink({ type: 'recovery', email: profile.email })
  if (error || !data?.properties?.action_link) throw new ApiError(502, 'Could not generate a recovery link')
  await logAudit({ userId: ctx.user.id, action: 'admin.recovery.generated', entity: 'profile', entityId: id })
  return json({ recoveryLink: data.properties.action_link })
})

// Permanently delete an account. Tries a hard delete of the auth.users row
// (which cascades to profiles and every cascade-linked table); if linked
// records on non-cascade tables make that impossible, falls back to a
// soft-delete + deactivation so the account can never sign in again.
// The founding-admin trigger blocks deleting the owner's account at DB level.
export const DELETE = api(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const id = await targetUserId(params)
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const { ctx } = result
  if (ctx.user.id === id) throw new ApiError(403, 'You cannot delete your own account')
  const client = adminClient()

  const target = found(dbData(await client.from('profiles').select('email,platform_role').eq('id', id).maybeSingle()), 'User')
  if (target.platform_role !== null && ctx.platformRole !== 'super_admin') {
    throw new ApiError(403, 'Only a super administrator can delete staff accounts')
  }

  // Audit BEFORE deleting — a hard delete removes the actor's ability to
  // attribute the event if log rows referenced the target as user_id.
  await logAudit({ userId: ctx.user.id, action: 'admin.user.deleted', entity: 'profile', entityId: id, meta: { email: target.email } })

  const { error } = await client.auth.admin.deleteUser(id)
  if (!error) return json({ ok: true, deleted: 'hard' })

  // FK-referenced rows (bids, orgs they created, audit lines…) block a hard
  // delete — soft-delete the auth user and shutter the profile instead.
  const { error: softError } = await client.auth.admin.deleteUser(id, true)
  if (softError) throw new ApiError(502, 'Could not delete the account')
  await client.from('profiles').update({ is_active: false, updated_at: new Date().toISOString() }).eq('id', id)
  await client.from('user_devices').delete().eq('user_id', id)
  return json({ ok: true, deleted: 'soft' })
})
