'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowLeft, Building2, Check, Crown, Handshake, Loader2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { ExplainedText } from '@/components/term-tip'
import { PRICING, usd } from '@/lib/pricing'
import { Card } from '@/components/ui'
import { cn } from '@/lib/utils'

const FREE_FEATURES = [
  'Browse every live eGP tender + private listings',
  'Plain-language summary & jargon buster on every tender',
  'Step-by-step "how to apply" guidance',
  'Document checklist — you assemble the bid pack yourself',
  'Track bids in My Bids & compliance document vault',
]

const PRO_FEATURES = [
  'Everything in Free',
  'Auto-generated, ready-to-submit bid document pack',
  'Submission letter, pricing schedule & declarations pre-filled',
  'Built-in validation — we flag missing info instead of wrong figures',
  'Print / PDF / Word export in one click',
  'Store & download compliance files (scans, PDFs) in your vault',
]

const PLATINUM_FEATURES = [
  'Everything in Pro',
  'Verified accountants & bid consultants prepare and submit for you',
  `Up to ${PRICING.platinum.monthlyCap} full tender preparations & submissions per month (about 1 per week)`,
  'Plus ~3% success fee of the awarded contract — only if you win',
  'You cover application costs (bid security, SPOC fees, materials)',
  'Dedicated consultant tracks your bid to award',
]

const ENTERPRISE_FEATURES = [
  'Pro features for every member of the organisation',
  'WhatsApp-style group chat for the whole team',
  'Slack / Teams / Discord integrations — relay workspace activity into the tools you already use',
  'Shared workspace — bids, vault & documents across the team',
  'Shared private tender listings & managed requests',
  'Role-based access — owner, admin, member, vendor',
  `${usd(PRICING.enterprise.setupOnceOff)} once-off setup for up to ${PRICING.enterprise.includedStaff} staff — custom terms above that`,
]

export default function UpgradePage() {
  const { configured, auth, isPro } = useAuth()
  const [sent, setSent] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')
  const [paid, setPaid] = useState(false)

  useEffect(() => {
    setPaid(new URLSearchParams(window.location.search).get('paid') === '1')
  }, [])

  async function requestUpgrade(plan: 'pro' | 'managed' | 'enterprise') {
    setPending(plan)
    setError('')
    try {
      const res = await fetch('/api/upgrade-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      })
      if (!res.ok) throw new Error('Could not send your request — please try again.')
      setSent(plan)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your request')
    } finally {
      setPending('')
    }
  }

  async function pay(plan: 'pro' | 'enterprise', provider: 'stripe' | 'paynow') {
    setPending(`${plan}-${provider}`)
    setError('')
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, provider }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.redirectUrl) throw new Error(data?.error || 'Could not start the payment — please try again.')
      window.location.href = data.redirectUrl
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the payment')
      setPending('')
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 workspace-container">
      <div className="space-y-8">
        <Link href={auth.user ? '/' : '/'} className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>

        {paid ? (
          <div role="status" className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-center text-sm font-semibold text-brand-800">
            Payment received — your plan activates as soon as the payment provider confirms. This usually takes under a minute.
          </div>
        ) : null}
        <div className="text-center">
          <Crown className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h1 className="text-3xl font-bold text-slate-900">Choose your plan</h1>
          <p className="text-sm text-slate-500 mt-2">
            Free forever for discovery and guidance. Upgrade to Pro when you&apos;re ready to let us do the paperwork.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-6">
          <Card className="flex flex-col p-6">
            <div className="text-sm font-semibold text-slate-500 uppercase tracking-wide">Free</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$0</span>
              <span className="text-sm text-slate-500">/ forever</span>
            </div>
            <p className="text-sm text-slate-500 mt-2">Find and understand tenders — then prepare your bid pack manually.</p>
            <ul className="mt-5 space-y-2.5">
              {FREE_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> <ExplainedText text={f} />
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            <div className={cn('mt-6 rounded-lg py-2.5 text-center text-sm font-semibold',
              configured && auth.user && !isPro ? 'bg-slate-100 text-slate-500' : 'bg-slate-100 text-slate-500')}>
              {configured && auth.user && !isPro ? 'Your current plan' : 'Free forever'}
            </div>
          </Card>

          <Card className="relative flex flex-col border-2 border-brand-500 p-6">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-bold text-white">
              RECOMMENDED
            </span>
            <div className="text-sm font-semibold text-brand-700 uppercase tracking-wide">Pro</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">{usd(PRICING.pro.monthly)}</span>
              <span className="text-sm text-slate-500">/ month</span>
            </div>
            <p className="text-sm text-slate-500 mt-2">Let Tenderpreneur generate the compliant, ready-to-submit bid document for you.</p>
            <ul className="mt-5 space-y-2.5">
              {PRO_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> <ExplainedText text={f} />
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            {configured && isPro ? (
              <div className="mt-6 rounded-lg bg-brand-50 py-2.5 text-center text-sm font-semibold text-brand-800">
                You&apos;re on Pro — enjoy the bid generator
              </div>
            ) : configured && auth.user ? (
              <div className="mt-6 space-y-2">
                <button onClick={() => void pay('pro', 'stripe')} disabled={Boolean(pending)}
                  className="w-full rounded-lg bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  {pending === 'pro-stripe' && <Loader2 className="w-4 h-4 animate-spin" />}
                  Pay with card (Stripe)
                </button>
                <button onClick={() => void pay('pro', 'paynow')} disabled={Boolean(pending)}
                  className="w-full rounded-lg border border-brand-600 py-2.5 text-sm font-bold text-brand-700 hover:bg-brand-50 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  {pending === 'pro-paynow' && <Loader2 className="w-4 h-4 animate-spin" />}
                  Pay with Paynow / EcoCash
                </button>
                {sent === 'pro' ? (
                  <p role="status" className="rounded-lg bg-brand-50 py-2 text-center text-xs font-semibold text-brand-800">
                    Request sent — our team will activate Pro for you
                  </p>
                ) : (
                  <button onClick={() => requestUpgrade('pro')} disabled={Boolean(pending)}
                    className="w-full py-1 text-center text-xs font-medium text-slate-500 hover:text-brand-700">
                    Or request manual activation
                  </button>
                )}
              </div>
            ) : (
              <Link href="/register"
                className="mt-6 block rounded-lg bg-brand-600 py-2.5 text-center text-sm font-bold text-white hover:bg-brand-700">
                Create free account first
              </Link>
            )}
          </Card>

          <Card className="relative flex flex-col border-2 border-amber-400 p-6">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-0.5 text-xs font-bold text-white whitespace-nowrap">
              DONE-FOR-YOU
            </span>
            <div className="text-sm font-semibold text-amber-700 uppercase tracking-wide flex items-center gap-1.5">
              <Handshake className="w-4 h-4" /> Platinum
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">{usd(PRICING.platinum.monthly)}</span>
              <span className="text-sm text-slate-500">/ month</span>
            </div>
            <ExplainedText
              className="mt-2 block text-sm text-slate-500"
              text={`Managed (done-for-you) bidding — up to ${PRICING.platinum.monthlyCap} full tender preparations & submissions per month, plus ${PRICING.platinum.successFeePct} of the awarded contract value, payable only when you win. You fund application costs (bid security, SPOC fees, materials); we do the work.`}
            />
            <ul className="mt-5 space-y-2.5">
              {PLATINUM_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" /> <ExplainedText text={f} />
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-slate-500">
              Each engagement is bound by the{' '}
              <Link href="/legal/managed-services" className="font-semibold text-amber-700 hover:underline">
                Managed Services &amp; Success Fee Agreement
              </Link>
              , signed electronically before work begins.
            </p>
            <div className="flex-1" />
            {configured && (auth.plan === 'managed' || auth.orgPlan === 'managed') ? (
              <div className="mt-6 rounded-lg bg-amber-50 py-2.5 text-center text-sm font-semibold text-amber-800">
                You&apos;re on Platinum
              </div>
            ) : configured && auth.user ? (
              <>
                {sent === 'managed' ? (
                  <div role="status" className="mt-6 rounded-lg bg-amber-50 py-2.5 text-center text-sm font-semibold text-amber-800">
                    Request sent — a consultant will contact you with terms
                  </div>
                ) : (
                  <button onClick={() => requestUpgrade('managed')} disabled={Boolean(pending)}
                    className="mt-6 w-full rounded-lg bg-amber-500 py-2.5 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                    {pending === 'managed' && <Loader2 className="w-4 h-4 animate-spin" />}
                    Request Platinum service
                  </button>
                )}
              </>
            ) : (
              <Link href="/register"
                className="mt-6 block rounded-lg bg-amber-500 py-2.5 text-center text-sm font-bold text-white hover:bg-amber-600">
                Create free account first
              </Link>
            )}
          </Card>

          <Card className="flex flex-col border-2 border-slate-700 p-6">
            <div className="text-sm font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
              <Building2 className="w-4 h-4" /> Enterprise
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">{usd(PRICING.enterprise.perUserMonthly)}</span>
              <span className="text-sm text-slate-500">/ user / month</span>
            </div>
            <p className="text-sm text-slate-500 mt-2">
              For organisations — <strong>{usd(PRICING.enterprise.setupOnceOff)} once-off setup</strong> (up to {PRICING.enterprise.includedStaff} staff; custom terms for larger
              teams), then per-seat billing. Every member gets Pro on the shared workspace.
            </p>
            <ul className="mt-5 space-y-2.5">
              {ENTERPRISE_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" /> <ExplainedText text={f} />
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            {configured && auth.user ? (
              auth.memberships.length ? (
                <div className="mt-6 space-y-2">
                  <button onClick={() => void pay('enterprise', 'stripe')} disabled={Boolean(pending)}
                    className="w-full rounded-lg bg-slate-800 py-2.5 text-sm font-bold text-white hover:bg-slate-900 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                    {pending === 'enterprise-stripe' && <Loader2 className="w-4 h-4 animate-spin" />}
                    Pay with card (Stripe)
                  </button>
                  <button onClick={() => void pay('enterprise', 'paynow')} disabled={Boolean(pending)}
                    className="w-full rounded-lg border border-slate-700 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                    {pending === 'enterprise-paynow' && <Loader2 className="w-4 h-4 animate-spin" />}
                    Pay with Paynow / EcoCash
                  </button>
                  {sent === 'enterprise' ? (
                    <p role="status" className="rounded-lg bg-slate-100 py-2 text-center text-xs font-semibold text-slate-700">
                      Request sent — our team will set up your organisation
                    </p>
                  ) : (
                    <button onClick={() => requestUpgrade('enterprise')} disabled={Boolean(pending)}
                      className="w-full py-1 text-center text-xs font-medium text-slate-500 hover:text-brand-700">
                      Or request manual onboarding
                    </button>
                  )}
                  <p className="text-center text-[11px] leading-4 text-slate-400">
                    Charged {usd(PRICING.enterprise.setupOnceOff)} setup + first month for your current team size.
                  </p>
                </div>
              ) : (
                <Link href="/org"
                  className="mt-6 block rounded-lg bg-slate-800 py-2.5 text-center text-sm font-bold text-white hover:bg-slate-900">
                  Create an organisation first
                </Link>
              )
            ) : (
              <Link href="/register"
                className="mt-6 block rounded-lg bg-slate-800 py-2.5 text-center text-sm font-bold text-white hover:bg-slate-900">
                Create free account first
              </Link>
            )}
          </Card>
        </div>
        {error && <p role="alert" className="text-sm text-red-600 text-center">{error}</p>}

        <p className="text-center text-xs text-slate-400 max-w-xl mx-auto">
          Pay online with Stripe (Visa / Mastercard) or Paynow (EcoCash, InnBucks, local cards) — activation is
          automatic once the payment confirms. Prefer bank transfer? Request manual activation instead. Pro is {usd(PRICING.pro.monthly)}/month; Platinum is {usd(PRICING.platinum.monthly)}/month plus a success
          fee (typically {PRICING.platinum.successFeePct} of award value) only if your bid wins — a consultant quotes the fee and disbursement
          schedule before work begins and you approve it first. Enterprise is {usd(PRICING.enterprise.setupOnceOff)} once-off setup for organisations
          with up to {PRICING.enterprise.includedStaff} staff (larger organisations get custom terms), plus {usd(PRICING.enterprise.perUserMonthly)} per user per month per seat.
        </p>
        <p className="text-center text-xs text-slate-500">
          Are you an accountant, economist or bid consultant?{' '}
          <Link href="/consultants/join" className="font-medium text-brand-700 underline">Join our consultant network</Link>{' '}
          and earn on managed bids.
        </p>
      </div>
    </div>
  )
}
