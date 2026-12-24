import {
  activatePaidPlan,
  attachProviderRef,
  creditApiWallet,
  deactivatePlan,
  findPaidSubscription,
  markPaymentPaid,
  stripe,
  updatePaymentStatusByProviderRef,
} from '@/lib/payments'
import { api, json } from '@/lib/workspace-api'

// Stripe webhook — signature verified with the endpoint's signing secret before
// any state changes. Set STRIPE_WEBHOOK_SECRET from the endpoint created for
// https://<domain>/api/payments/stripe/webhook.
export const POST = api(async (request: Request) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  const signature = request.headers.get('stripe-signature')
  if (!secret || !signature) return json({ error: 'Not configured' }, 400)

  const rawBody = await request.text()
  let event
  try {
    event = stripe().webhooks.constructEvent(rawBody, signature, secret)
  } catch {
    return json({ error: 'Invalid signature' }, 400)
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object
    const paid = await markPaymentPaid(session.id)
    if (paid) {
      if (typeof session.subscription === 'string') await attachProviderRef(session.id, session.subscription)
      if (paid.purpose === 'api_topup') {
        await creditApiWallet({
          userId: paid.user_id,
          orgId: paid.org_id,
          amountUsd: Number(paid.amount_usd),
          reference: session.id,
          provider: 'stripe',
        })
      } else {
        await activatePaidPlan({
          userId: paid.user_id,
          orgId: paid.org_id,
          purpose: paid.purpose,
          seats: paid.seats,
          provider: 'stripe',
        })
      }
    }
  } else if (event.type === 'customer.subscription.deleted') {
    const subscription = event.data.object
    const payment = await findPaidSubscription(subscription.id)
    if (payment) {
      await updatePaymentStatusByProviderRef(subscription.id, 'cancelled')
      await deactivatePlan(payment)
    }
  }

  return json({ received: true })
})
