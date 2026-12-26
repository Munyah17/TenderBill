import 'server-only'

import { NextResponse } from 'next/server'
import { requireApiKey } from '@/lib/api-keys'
import { createAdminClient } from '@/lib/supabase/admin'

// Usage-based API billing. Rate classes map endpoint cost → a per-call debit
// against the workspace's pre-funded wallet (api_wallet_debit RPC is atomic).
// Reprice here; the developer portal renders this same card.

export type ApiRateClass = 'free' | 'list' | 'detail' | 'document' | 'write'

export const API_RATES: Record<Exclude<ApiRateClass, 'free'>, number> = {
  list: 0.01, // GET collections: tenders, awards, bids, documents, generated-docs
  detail: 0.02, // GET single records (tender detail triggers a live eGP parse)
  document: 0.05, // full generated-document payloads
  write: 0.25, // POST private tender listing submissions
} as const

export const API_TRIAL_CREDIT = 2 // free credit on every new wallet
export const TOPUP_MIN_USD = 5
export const TOPUP_MAX_USD = 500
export const TOPUP_PRESETS = [10, 25, 50, 100] as const

export function apiRateFor(endpointClass: ApiRateClass): number {
  return endpointClass === 'free' ? 0 : API_RATES[endpointClass]
}

type Guard = Awaited<ReturnType<typeof requireApiKey>>
export type BillableApiKey = Extract<Guard, { ok: true }>

// requireApiKey + wallet debit. The paid-plan gate in requireApiKey still
// applies; on top of it every billable call must be covered by the workspace
// wallet (trial credit included). Insufficient balance → 402.
export async function requireBillableApiKey(
  request: Request,
  scope: 'read' | 'write',
  endpointClass: ApiRateClass,
): Promise<Guard> {
  const result = await requireApiKey(request, scope)
  if (!result.ok) return result

  const cost = apiRateFor(endpointClass)
  // Platform owners get unmetered API access — the usage wallet is for
  // paying customers, not staff integrations.
  if (cost <= 0 || result.ownerPlatformRole === 'super_admin') return result

  const admin = createAdminClient()
  if (!admin) {
    return { ok: false, response: NextResponse.json({ error: 'API billing is not configured' }, { status: 503 }) }
  }
  const path = new URL(request.url).pathname
  const { error } = await admin.rpc('api_wallet_debit', {
    p_user: result.ctx.user.id,
    p_org: result.ctx.activeOrgId,
    p_key: result.apiKey.id,
    p_endpoint: `${request.method} ${path}`,
    p_cost: cost,
    p_trial: API_TRIAL_CREDIT,
  })
  if (error) {
    if (error.code === 'P0402' || error.message.includes('insufficient')) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: 'Insufficient API credit — top up your wallet on the API Access page' },
          { status: 402 },
        ),
      }
    }
    console.error('[api-billing] debit failed:', error.code)
    return { ok: false, response: NextResponse.json({ error: 'Could not complete the billing request' }, { status: 502 }) }
  }
  return result
}
