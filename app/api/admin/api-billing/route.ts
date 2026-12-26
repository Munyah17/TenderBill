import { logAudit, requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, bodyObject, dbData, found, json, oneOf, text, uuid } from '@/lib/workspace-api'

// Super-admin view over usage-based API billing: every workspace wallet,
// every issued key, endpoint-level usage/revenue aggregates — plus operator
// actions (revoke keys, grant courtesy credit). Service-role only.
export const GET = api(async () => {
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const [wallets, keys, ledger] = await Promise.all([
    client.from('api_wallets').select('*').order('updated_at', { ascending: false }).limit(300),
    client.from('api_keys')
      .select('id, user_id, org_id, name, prefix, scopes, last_used_at, revoked_at, created_at')
      .order('created_at', { ascending: false }).limit(300),
    client.from('api_wallet_ledger')
      .select('wallet_id, kind, amount_usd, endpoint, created_at')
      .order('created_at', { ascending: false }).limit(5000),
  ])
  if (wallets.error || keys.error || ledger.error) throw new ApiError(502, 'Could not complete the database request')

  // Resolve owner labels for wallets + keys in two batch lookups.
  const userIds = [...new Set([...(wallets.data ?? []), ...(keys.data ?? [])].map((r) => r.user_id).filter(Boolean))]
  const orgIds = [...new Set([...(wallets.data ?? []), ...(keys.data ?? [])].map((r) => r.org_id).filter(Boolean))] as string[]
  const [profiles, orgs] = await Promise.all([
    userIds.length ? client.from('profiles').select('id, email, full_name').in('id', userIds) : { data: [] },
    orgIds.length ? client.from('organizations').select('id, name').in('id', orgIds) : { data: [] },
  ])
  const userLabel = new Map((profiles.data ?? []).map((p) => [p.id, p.full_name || p.email || p.id.slice(0, 8)]))
  const orgLabel = new Map((orgs.data ?? []).map((o) => [o.id, o.name]))

  // Aggregate the ledger in memory: totals + per-endpoint usage.
  const totals = { calls: 0, revenue: 0, topups: 0, trial: 0, debited: 0 }
  const byEndpoint = new Map<string, { calls: number; spent: number }>()
  const byWallet = new Map<string, { calls: number; spent: number }>()
  for (const row of ledger.data ?? []) {
    const amount = Number(row.amount_usd)
    if (row.kind === 'debit') {
      totals.calls += 1
      totals.debited += amount
      const e = byEndpoint.get(row.endpoint) ?? { calls: 0, spent: 0 }
      e.calls += 1
      e.spent += amount
      byEndpoint.set(row.endpoint, e)
      const w = byWallet.get(row.wallet_id) ?? { calls: 0, spent: 0 }
      w.calls += 1
      w.spent += amount
      byWallet.set(row.wallet_id, w)
    } else if (row.kind === 'topup') {
      totals.topups += amount
      totals.revenue += amount // only real top-ups count as revenue
    } else if (row.kind === 'trial') totals.trial += amount
  }

  return json({
    wallets: (wallets.data ?? []).map((w) => ({
      ...w,
      balance_usd: Number(w.balance_usd),
      lifetime_credited: Number(w.lifetime_credited),
      lifetime_debited: Number(w.lifetime_debited),
      owner_label: w.org_id ? orgLabel.get(w.org_id) ?? 'Organisation' : userLabel.get(w.user_id) ?? 'Personal workspace',
      workspace: w.org_id ? 'organisation' : 'personal',
      usage: byWallet.get(w.id) ?? { calls: 0, spent: 0 },
    })),
    keys: (keys.data ?? []).map((k) => ({
      ...k,
      owner_label: k.org_id ? orgLabel.get(k.org_id) ?? 'Organisation' : userLabel.get(k.user_id) ?? 'Personal workspace',
      workspace: k.org_id ? 'organisation' : 'personal',
    })),
    usageByEndpoint: [...byEndpoint.entries()]
      .map(([endpoint, v]) => ({ endpoint, ...v }))
      .sort((a, b) => b.calls - a.calls),
    totals,
  })
})

export const PATCH = api(async (request: Request) => {
  const body = await bodyObject(request)
  const action = oneOf(['revoke_key', 'adjust_wallet'] as const)(body.action, 'action')
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const { ctx } = result
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  if (action === 'revoke_key') {
    const id = uuid(body.keyId, 'keyId')
    const key = found(dbData(await client.from('api_keys')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id).is('revoked_at', null)
      .select('id, name, user_id, org_id').maybeSingle()), 'API key')
    await logAudit({
      orgId: key.org_id, userId: ctx.user.id,
      action: 'admin.api_key.revoked', entity: 'api_key', entityId: id, meta: { name: key.name },
    })
    return json({ ok: true })
  }

  // Manual top-up or courtesy credit onto a workspace wallet. Accepts either
  // a walletId (existing wallet) or a userId (personal wallet is ensured via
  // the RPC — users who have never called the API can still be funded).
  // Cash/bank transfers are real revenue — a 'manual' paid payment row is
  // recorded; 'comp' is a courtesy credit with no payment record.
  const amount = Number(body.amountUsd)
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000) {
    throw new ApiError(400, 'Top-up must be a positive amount up to $10,000')
  }
  const method = oneOf(['cash', 'bank_transfer', 'other', 'comp'] as const)(body.method ?? 'cash', 'method')
  const note = body.note == null ? '' : text(body.note, 'note').slice(0, 200)

  let wallet: { id: string; user_id: string; org_id: string | null }
  if (body.userId) {
    const userId = uuid(body.userId, 'userId')
    found(dbData(await client.from('profiles').select('id').eq('id', userId).maybeSingle()), 'User')
    const { data: walletId, error: ensureError } = await client.rpc('api_wallet_ensure', {
      p_user: userId, p_org: null, p_trial: 0,
    })
    if (ensureError || !walletId) throw new ApiError(502, 'Could not create the wallet')
    wallet = { id: walletId as string, user_id: userId, org_id: null }
  } else {
    const walletId = uuid(body.walletId, 'walletId')
    wallet = found(dbData(await client.from('api_wallets')
      .select('id, user_id, org_id').eq('id', walletId).maybeSingle()), 'Wallet')
  }

  const reference = `manual-${crypto.randomUUID()}`
  if (method !== 'comp') {
    const { error: payError } = await client.from('payments').insert({
      user_id: wallet.user_id,
      org_id: wallet.org_id,
      provider: 'manual',
      purpose: 'api_topup',
      amount_usd: Math.round(amount * 100) / 100,
      reference,
      status: 'paid',
      meta: { method, note, recorded_by: ctx.user.id },
    })
    if (payError) throw new ApiError(502, 'Could not record the payment')
  }

  const { error } = await client.rpc('api_wallet_credit', {
    p_user: wallet.user_id,
    p_org: wallet.org_id,
    p_amount: Math.round(amount * 100) / 100,
    p_reference: reference,
    p_kind: method === 'comp' ? 'adjustment' : 'topup',
    p_meta: { method, note, admin_user_id: ctx.user.id },
  })
  if (error) throw new ApiError(502, 'Could not complete the database request')
  await logAudit({
    orgId: wallet.org_id, userId: ctx.user.id,
    action: 'admin.api_wallet.topped_up', entity: 'api_wallet', entityId: wallet.id,
    meta: { amountUsd: amount, method, note, reference },
  })
  return json({ ok: true })
})
