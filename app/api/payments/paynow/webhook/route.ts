import { activatePaidPlan, creditApiWallet, markPaymentPaid, paynowVerifyResult, updatePaymentStatus } from '@/lib/payments'
import { api, json } from '@/lib/workspace-api'

// Paynow result URL — Paynow POSTs the outcome here after the payer finishes.
// The SHA512 hash over every field is verified against the integration key
// before anything is trusted.
export const POST = api(async (request: Request) => {
  const rawBody = await request.text()
  const params = paynowVerifyResult(rawBody)
  if (!params) return json({ error: 'Invalid hash' }, 400)

  const reference = params.get('reference') ?? ''
  const status = (params.get('status') ?? '').toLowerCase()
  if (status === 'paid' || status === 'awaiting delivery') {
    const paid = await markPaymentPaid(reference)
    if (paid) {
      if (paid.purpose === 'api_topup') {
        await creditApiWallet({
          userId: paid.user_id,
          orgId: paid.org_id,
          amountUsd: Number(paid.amount_usd),
          reference,
          provider: 'paynow',
        })
      } else {
        await activatePaidPlan({
          userId: paid.user_id,
          orgId: paid.org_id,
          purpose: paid.purpose,
          seats: paid.seats,
          provider: 'paynow',
        })
      }
    }
  } else if (status === 'cancelled' || status === 'failed' || status === 'disputed' || status === 'refunded') {
    await updatePaymentStatus(reference, status === 'refunded' ? 'refunded' : 'failed')
  }

  return json({ received: true })
})
