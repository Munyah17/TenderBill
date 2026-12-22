import { requireAuth } from '@/lib/auth'
import {
  appBaseUrl,
  paynowInitiate,
  priceFor,
  recordPayment,
  stripe,
  type PaymentProvider,
  type PaymentPurpose,
} from '@/lib/payments'
import { PRICING } from '@/lib/pricing'
import { api, bodyObject, ApiError, json } from '@/lib/workspace-api'

// Starts a paid checkout for a plan upgrade. Returns a redirect URL — Stripe
// Checkout for cards, Paynow for EcoCash/local methods. The matching webhook
// activates the plan once the gateway confirms payment.
export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result

  const body = await bodyObject(request)
  const provider = body.provider as PaymentProvider
  const purpose = body.plan as PaymentPurpose
  if (provider !== 'stripe' && provider !== 'paynow') throw new ApiError(400, 'Unsupported payment provider')
  if (purpose !== 'pro' && purpose !== 'enterprise') throw new ApiError(400, 'Unsupported plan')

  const base = appBaseUrl(request)
  const orgId = purpose === 'enterprise' ? ctx.activeOrgId : null
  let seats = 1
  if (purpose === 'enterprise') {
    if (!orgId) throw new ApiError(400, 'Select an organisation workspace before paying for Enterprise')
    const { count } = await supabase.from('org_members').select('user_id', { count: 'exact', head: true }).eq('org_id', orgId)
    seats = Math.max(1, count ?? 1)
  }

  const amountUsd = priceFor(purpose, seats)
  const description = purpose === 'enterprise'
    ? `Tenderpreneur Enterprise — ${PRICING.enterprise.setupOnceOff} setup + ${seats} seat(s) x ${PRICING.enterprise.perUserMonthly} first month`
    : `Tenderpreneur Pro — ${PRICING.pro.monthly}/month`

  if (provider === 'stripe') {
    const session = await stripe().checkout.sessions.create({
      mode: purpose === 'pro' ? 'subscription' : 'payment',
      customer_email: ctx.user.email,
      success_url: `${base}/upgrade?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/upgrade?cancelled=1`,
      line_items: purpose === 'enterprise'
        ? [
            {
              quantity: 1,
              price_data: {
                currency: 'usd',
                unit_amount: PRICING.enterprise.setupOnceOff * 100,
                product_data: { name: 'Tenderpreneur Enterprise setup (once-off)' },
              },
            },
            {
              quantity: seats,
              price_data: {
                currency: 'usd',
                unit_amount: PRICING.enterprise.perUserMonthly * 100,
                product_data: { name: 'Tenderpreneur Enterprise seat — first month' },
              },
            },
          ]
        : [
            {
              quantity: 1,
              price_data: {
                currency: 'usd',
                unit_amount: PRICING.pro.monthly * 100,
                recurring: { interval: 'month' },
                product_data: { name: 'Tenderpreneur Pro' },
              },
            },
          ],
      metadata: { purpose, userId: ctx.user.id, orgId: orgId ?? '', seats: String(seats) },
      subscription_data: purpose === 'pro' ? { metadata: { userId: ctx.user.id } } : undefined,
    })
    await recordPayment({
      userId: ctx.user.id,
      orgId,
      provider,
      purpose,
      amountUsd,
      reference: session.id,
      providerRef: typeof session.subscription === 'string' ? session.subscription : undefined,
      seats: purpose === 'enterprise' ? seats : undefined,
      meta: { description },
    })
    if (!session.url) throw new ApiError(502, 'Stripe did not return a checkout URL')
    return json({ redirectUrl: session.url })
  }

  const reference = `TP-${crypto.randomUUID()}`
  const { redirectUrl, pollUrl } = await paynowInitiate({
    reference,
    amountUsd,
    description,
    returnUrl: `${base}/upgrade?paid=1&reference=${reference}`,
    resultUrl: `${base}/api/payments/paynow/webhook`,
    email: ctx.user.email,
  })
  await recordPayment({
    userId: ctx.user.id,
    orgId,
    provider,
    purpose,
    amountUsd,
    reference,
    providerRef: pollUrl,
    seats: purpose === 'enterprise' ? seats : undefined,
    meta: { description },
  })
  return json({ redirectUrl })
})
