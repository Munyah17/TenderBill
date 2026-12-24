import { requireAuth } from '@/lib/auth'
import { API_RATES, API_TRIAL_CREDIT, TOPUP_PRESETS } from '@/lib/api-billing'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, json } from '@/lib/workspace-api'

// Wallet status for the developer portal: balance + recent usage/top-ups for
// the active workspace. Wallets bind to (user, org) exactly like API keys.
export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx } = result
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  let query = client.from('api_wallets').select('*').eq('user_id', ctx.user.id)
  query = ctx.activeOrgId ? query.eq('org_id', ctx.activeOrgId) : query.is('org_id', null)
  const { data: wallet, error } = await query.maybeSingle()
  if (error) throw new ApiError(502, 'Could not complete the database request')

  const { data: ledger } = wallet
    ? await client.from('api_wallet_ledger')
        .select('id, kind, amount_usd, balance_after, endpoint, reference, meta, created_at')
        .eq('wallet_id', wallet.id)
        .order('created_at', { ascending: false })
        .limit(100)
    : { data: [] }

  return json({
    wallet: wallet
      ? {
          balance: Number(wallet.balance_usd),
          lifetimeCredited: Number(wallet.lifetime_credited),
          lifetimeDebited: Number(wallet.lifetime_debited),
        }
      : { balance: 0, lifetimeCredited: 0, lifetimeDebited: 0 },
    ledger: ledger ?? [],
    rates: API_RATES,
    trialCredit: API_TRIAL_CREDIT,
    topupPresets: TOPUP_PRESETS,
  })
})
