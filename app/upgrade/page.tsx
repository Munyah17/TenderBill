'use client'

import Link from 'next/link'
import { useState } from 'react'
import { ArrowLeft, Check, Crown, Loader2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card } from '@/components/ui'
import { cn } from '@/lib/utils'

const FREE_FEATURES = [
  'Browse every live eGP tender + direct listings',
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
]

export default function UpgradePage() {
  const { configured, auth, isPro, loading } = useAuth()
  const [sent, setSent] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function requestUpgrade() {
    setPending(true)
    setError('')
    try {
      const res = await fetch('/api/upgrade-request', { method: 'POST' })
      if (!res.ok) throw new Error('Could not send your request — please try again.')
      setSent(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your request')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 py-12 px-6">
      <div className="max-w-4xl mx-auto space-y-8">
        <Link href={auth.user ? '/' : '/'} className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> Back
        </Link>

        <div className="text-center">
          <Crown className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h1 className="text-3xl font-bold text-slate-900">Choose your plan</h1>
          <p className="text-sm text-slate-500 mt-2">
            Free forever for discovery and guidance. Upgrade to Pro when you&apos;re ready to let us do the paperwork.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          <Card className="p-6">
            <div className="text-sm font-semibold text-slate-500 uppercase tracking-wide">Free</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$0</span>
              <span className="text-sm text-slate-500">/ forever</span>
            </div>
            <p className="text-sm text-slate-500 mt-2">Find and understand tenders — then prepare your bid pack manually.</p>
            <ul className="mt-5 space-y-2.5">
              {FREE_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <div className={cn('mt-6 rounded-lg py-2.5 text-center text-sm font-semibold',
              configured && auth.user && !isPro ? 'bg-slate-100 text-slate-500' : 'bg-slate-100 text-slate-500')}>
              {configured && auth.user && !isPro ? 'Your current plan' : 'Free forever'}
            </div>
          </Card>

          <Card className="p-6 border-2 border-brand-500 relative">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-bold text-white">
              RECOMMENDED
            </span>
            <div className="text-sm font-semibold text-brand-700 uppercase tracking-wide">Pro</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">Pro</span>
            </div>
            <p className="text-sm text-slate-500 mt-2">Let Tender Bill generate the compliant, ready-to-submit bid document for you.</p>
            <ul className="mt-5 space-y-2.5">
              {PRO_FEATURES.map((f) => (
                <li key={f} className="flex items-start gap-2 text-sm text-slate-700">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            {configured && isPro ? (
              <div className="mt-6 rounded-lg bg-brand-50 py-2.5 text-center text-sm font-semibold text-brand-800">
                You&apos;re on Pro — enjoy the bid generator
              </div>
            ) : configured && auth.user ? (
              <>
                {sent ? (
                  <div role="status" className="mt-6 rounded-lg bg-brand-50 py-2.5 text-center text-sm font-semibold text-brand-800">
                    Request sent — our team will activate Pro for you
                  </div>
                ) : (
                  <button onClick={requestUpgrade} disabled={pending}
                    className="mt-6 w-full rounded-lg bg-brand-600 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                    {pending && <Loader2 className="w-4 h-4 animate-spin" />}
                    Request Pro upgrade
                  </button>
                )}
                {error && <p role="alert" className="mt-2 text-xs text-red-600 text-center">{error}</p>}
              </>
            ) : (
              <Link href="/register"
                className="mt-6 block rounded-lg bg-brand-600 py-2.5 text-center text-sm font-bold text-white hover:bg-brand-700">
                Create free account first
              </Link>
            )}
          </Card>
        </div>

        <p className="text-center text-xs text-slate-400 max-w-xl mx-auto">
          Pro activation is currently handled by the Tender Bill team — request an upgrade and we&apos;ll be in touch
          about payment (EcoCash / Paynow / bank transfer). Organisations can subscribe once so every member gets Pro.
        </p>
      </div>
    </div>
  )
}
