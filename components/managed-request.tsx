'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Handshake, Loader2, Send } from 'lucide-react'
import { ExplainedText } from '@/components/term-tip'
import { PRICING, usd } from '@/lib/pricing'
import type { ManagedRequest } from '@/lib/workspace'
import { workspaceRequest } from '@/lib/workspace-client'

// "Have our team handle this bid" — lets any signed-in user request the
// Managed (Done-For-You) service on a specific tender. The platform team
// reviews and quotes a success fee + disbursement terms.
export function ManagedRequestButton({ tender }: { tender: { id: string; title: string; procuringEntity: string; closingDate: string } }) {
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function submit() {
    setPending(true)
    setError('')
    try {
      await workspaceRequest<ManagedRequest>('/api/managed-requests', {
        method: 'POST',
        body: {
          tender_id: tender.id,
          tender_title: tender.title,
          tender_entity: tender.procuringEntity,
          tender_closing: tender.closingDate,
          message,
        },
      })
      setSent(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your request')
    } finally {
      setPending(false)
    }
  }

  if (sent) {
    return (
      <div className="rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800 no-print">
        <b>Request sent.</b> Our consultants will review this tender and send you a quote (Managed subscription
        + success fee — you only pay the percentage if you win).
      </div>
    )
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-sm font-semibold text-amber-800 hover:bg-amber-100 no-print">
        <Handshake className="w-4 h-4" /> Let our team handle this bid
      </button>
    )
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3 no-print">
      <p className="text-sm font-semibold text-amber-900 flex items-center gap-2">
        <Handshake className="w-4 h-4" /> Managed Bid Service request
      </p>
      <ExplainedText
        className="block text-xs text-amber-800"
        text={`Our accountants & bid consultants will prepare and submit this tender for you. Terms: Platinum subscription (${usd(PRICING.platinum.monthly)}/month — covers up to ${PRICING.platinum.monthlyCap} full preparations & submissions per month) + success fee on award + you cover application costs (bid security, SPOC fees, materials).`}
      />
      <p className="text-xs text-amber-800">
        Before work begins you&apos;ll sign the{' '}
        <Link href="/legal/managed-services" target="_blank" className="font-semibold underline hover:text-amber-900">
          Managed Services &amp; Success Fee Agreement
        </Link>{' '}
        electronically — that signature binds the success fee on award.
      </p>
      <textarea
        rows={2} value={message} onChange={(e) => setMessage(e.target.value)}
        placeholder="Anything we should know? (e.g. your capacity, deadlines, questions)"
        className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
      />
      <div className="flex items-center gap-2">
        <button onClick={submit} disabled={pending}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60">
          {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          Send request
        </button>
        <button onClick={() => setOpen(false)} className="text-sm text-amber-800 hover:underline">Cancel</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  )
}
