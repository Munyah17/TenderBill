import 'server-only'

import { createHash } from 'crypto'
import Stripe from 'stripe'
import { logAudit } from '@/lib/auth'
import { PRICING } from '@/lib/pricing'
import { createAdminClient } from '@/lib/supabase/admin'

export type PaymentProvider = 'stripe' | 'paynow' | 'manual'
export type PaymentPurpose = 'pro' | 'enterprise' | 'api_topup'

export function appBaseUrl(request: Request): string {
  return (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '')
}

let stripeClient: Stripe | null = null

export function stripe(): Stripe {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Stripe is not configured')
  if (!stripeClient) stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY)
  return stripeClient
}

export function paynowCredentials() {
  const id = process.env.PAYNOW_INTEGRATION_ID
  const key = process.env.PAYNOW_INTEGRATION_KEY
  if (!id || !key) throw new Error('Paynow is not configured')
  return { id, key }
}

export function priceFor(purpose: PaymentPurpose, seats: number): number {
  if (purpose === 'enterprise') {
    return PRICING.enterprise.setupOnceOff + PRICING.enterprise.perUserMonthly * seats
  }
  return PRICING.pro.monthly
}

// Credits a paid API-wallet top-up. Idempotent per payment reference inside
// the api_wallet_credit RPC — duplicate webhook deliveries can't double-fund.
export async function creditApiWallet(params: {
  userId: string
  orgId: string | null
  amountUsd: number
  reference: string
  provider: PaymentProvider
}) {
  const admin = createAdminClient()
  if (!admin) return
  const { error } = await admin.rpc('api_wallet_credit', {
    p_user: params.userId,
    p_org: params.orgId,
    p_amount: params.amountUsd,
    p_reference: params.reference,
    p_kind: 'topup',
    p_meta: { provider: params.provider },
  })
  if (error) console.error('[payments] api wallet credit failed:', error.code)
  else {
    await logAudit({
      orgId: params.orgId,
      userId: params.userId,
      action: 'api_wallet.topped_up',
      entity: 'api_wallet',
      entityId: params.orgId ?? params.userId,
      meta: { provider: params.provider, amountUsd: params.amountUsd, reference: params.reference },
    })
  }
}

export async function recordPayment(row: {
  userId: string
  orgId: string | null
  provider: PaymentProvider
  purpose: PaymentPurpose
  amountUsd: number
  reference: string
  providerRef?: string
  seats?: number
  meta?: Record<string, unknown>
}) {
  const admin = createAdminClient()
  if (!admin) throw new Error('Database is not configured')
  const { error } = await admin.from('payments').insert({
    user_id: row.userId,
    org_id: row.orgId,
    provider: row.provider,
    purpose: row.purpose,
    amount_usd: row.amountUsd,
    reference: row.reference,
    provider_ref: row.providerRef ?? null,
    seats: row.seats ?? null,
    meta: row.meta ?? {},
  })
  if (error) throw new Error('Could not record the payment')
}

// Idempotent — only a still-pending row transitions to paid, so duplicate
// webhook deliveries can't re-trigger activation side effects.
export async function markPaymentPaid(reference: string): Promise<{
  user_id: string
  org_id: string | null
  purpose: PaymentPurpose
  seats: number | null
  provider: PaymentProvider
  amount_usd: number
} | null> {
  const admin = createAdminClient()
  if (!admin) return null
  const { data } = await admin
    .from('payments')
    .update({ status: 'paid', updated_at: new Date().toISOString() })
    .eq('reference', reference)
    .eq('status', 'pending')
    .select('user_id, org_id, purpose, seats, provider, amount_usd')
    .maybeSingle()
  return data
}

export async function updatePaymentStatus(reference: string, status: 'failed' | 'refunded') {
  const admin = createAdminClient()
  if (!admin) return
  await admin.from('payments')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('reference', reference)
    .eq('status', 'pending')
}

export async function updatePaymentStatusByProviderRef(providerRef: string, status: 'failed' | 'refunded' | 'cancelled') {
  const admin = createAdminClient()
  if (!admin) return
  await admin.from('payments')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('provider_ref', providerRef)
    .eq('status', 'paid')
}

export async function attachProviderRef(reference: string, providerRef: string) {
  const admin = createAdminClient()
  if (!admin) return
  await admin.from('payments').update({ provider_ref: providerRef }).eq('reference', reference)
}

// Grants Pro on the profile (personal plan) or organisation (enterprise).
// Enterprise activates the 'pro' tier on the org — the same mapping the manual
// upgrade-request flow uses; billing specifics live on the payment row.
export async function activatePaidPlan(params: {
  userId: string
  orgId: string | null
  purpose: PaymentPurpose
  seats?: number | null
  provider: PaymentProvider
  days?: number
}) {
  const admin = createAdminClient()
  if (!admin) return
  const expires = new Date(Date.now() + (params.days ?? 31) * 86_400_000).toISOString()
  const update = { subscription_tier: 'pro', subscription_expires_at: expires }
  if (params.orgId) {
    await admin.from('organizations').update(update).eq('id', params.orgId)
  } else {
    await admin.from('profiles').update(update).eq('id', params.userId)
  }
  await logAudit({
    orgId: params.orgId,
    userId: params.userId,
    action: 'plan.activated',
    entity: 'subscription',
    entityId: params.orgId ?? params.userId,
    meta: {
      purpose: params.purpose,
      provider: params.provider,
      seats: params.seats ?? null,
      expires,
      workspace: params.orgId ? 'organisation' : 'personal',
    },
  })
}

// Downgrades a cancelled/lapsed plan back to free.
export async function deactivatePlan(payment: { user_id: string; org_id: string | null; provider: PaymentProvider }) {
  const admin = createAdminClient()
  if (!admin) return
  const update = { subscription_tier: 'free', subscription_expires_at: null }
  if (payment.org_id) {
    await admin.from('organizations').update(update).eq('id', payment.org_id)
  } else {
    await admin.from('profiles').update(update).eq('id', payment.user_id)
  }
  await logAudit({
    orgId: payment.org_id,
    userId: payment.user_id,
    action: 'plan.deactivated',
    entity: 'subscription',
    entityId: payment.org_id ?? payment.user_id,
    meta: { provider: payment.provider },
  })
}

export async function findPaidSubscription(providerRef: string) {
  const admin = createAdminClient()
  if (!admin) return null
  const { data } = await admin
    .from('payments')
    .select('user_id, org_id, provider')
    .eq('provider_ref', providerRef)
    .eq('status', 'paid')
    .maybeSingle()
  return data
}

// --- Paynow ---------------------------------------------------------------

const PAYNOW_INIT_URL = 'https://www.paynow.co.zw/interface/initiatetransaction'

function paynowHash(values: string[], key: string) {
  return createHash('sha512').update(values.join('') + key, 'utf8').digest('hex').toUpperCase()
}

export async function paynowInitiate(params: {
  reference: string
  amountUsd: number
  description: string
  returnUrl: string
  resultUrl: string
  email: string
}): Promise<{ redirectUrl: string; pollUrl: string }> {
  const { id, key } = paynowCredentials()
  // Field order is significant — the hash concatenates values in post order.
  const fields: [string, string][] = [
    ['id', id],
    ['reference', params.reference],
    ['amount', params.amountUsd.toFixed(2)],
    ['additionalinfo', params.description.slice(0, 255)],
    ['returnurl', params.returnUrl],
    ['resulturl', params.resultUrl],
    ['authemail', params.email],
    ['status', 'Message'],
  ]
  const body = new URLSearchParams(fields)
  body.set('hash', paynowHash(fields.map(([, v]) => v), key))

  const response = await fetch(PAYNOW_INIT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(20_000),
  })
  const text = await response.text()
  const reply = new URLSearchParams(text)
  const replyHash = reply.get('hash') ?? ''
  const replyValues = [...reply.entries()].filter(([k]) => k.toLowerCase() !== 'hash').map(([, v]) => v)
  const valid = paynowHash(replyValues, key) === replyHash.toUpperCase()

  if (!valid || (reply.get('status') ?? '').toLowerCase() !== 'ok') {
    throw new Error('Paynow could not initiate the payment')
  }
  const redirectUrl = reply.get('browserurl')
  const pollUrl = reply.get('pollurl')
  if (!redirectUrl || !pollUrl) throw new Error('Paynow returned an incomplete response')
  return { redirectUrl, pollUrl }
}

// Validates a Paynow result webhook body. Returns the fields when the hash
// checks out, null otherwise — callers must reject on null.
export function paynowVerifyResult(rawBody: string): URLSearchParams | null {
  const { key } = paynowCredentials()
  const params = new URLSearchParams(rawBody)
  const hash = params.get('hash') ?? ''
  if (!hash) return null
  const values = [...params.entries()].filter(([k]) => k.toLowerCase() !== 'hash').map(([, v]) => v)
  return paynowHash(values, key) === hash.toUpperCase() ? params : null
}
