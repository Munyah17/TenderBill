'use client'

import { useEffect, useState } from 'react'
import { FileSignature, Loader2, ShieldCheck, X } from 'lucide-react'
import { Card, Spinner } from '@/components/ui'
import type { ManagedRequest, ServiceAgreement } from '@/lib/workspace'
import { workspaceRequest } from '@/lib/workspace-client'

type TermsPayload = {
  version: string
  terms: string
  requires_signature: boolean
  agreement: ServiceAgreement | null
}

// Clickwrap acceptance flow for the Managed Services & Success Fee Agreement.
// Displays the verbatim terms that will be stored, collects a typed signature,
// three explicit confirmations and (for organisations) signatory capacity.
export function ManagedAgreementModal({ request, needsCapacity, onSigned, onClose }: {
  request: ManagedRequest
  needsCapacity: boolean
  onSigned: () => void
  onClose: () => void
}) {
  const [payload, setPayload] = useState<TermsPayload | null>(null)
  const [loadError, setLoadError] = useState('')
  const [name, setName] = useState('')
  const [capacity, setCapacity] = useState('')
  const [confirmRead, setConfirmRead] = useState(false)
  const [confirmFee, setConfirmFee] = useState(false)
  const [confirmAuthority, setConfirmAuthority] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    workspaceRequest<TermsPayload>(`/api/managed-requests/${request.id}/accept`)
      .then(setPayload)
      .catch((e) => setLoadError(e instanceof Error ? e.message : 'Could not load the agreement'))
  }, [request.id])

  const ready = Boolean(payload) && name.trim().length >= 3 && confirmRead && confirmFee && confirmAuthority
    && (!needsCapacity || capacity.trim().length > 0)

  async function sign() {
    if (!payload || !ready) return
    setPending(true)
    setError('')
    try {
      await workspaceRequest(`/api/managed-requests/${request.id}/accept`, {
        method: 'POST',
        body: {
          signer_name: name.trim(),
          signer_capacity: capacity.trim(),
          confirm_read: confirmRead,
          confirm_fee: confirmFee,
          confirm_authority: confirmAuthority,
        },
      })
      onSigned()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not record your signature')
      setPending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Sign the managed services agreement">
      <Card className="w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <FileSignature className="size-5 text-amber-600" /> Managed Services &amp; Success Fee Agreement
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Read the agreement, confirm each statement and type your full legal name to sign electronically.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loadError ? (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>
          ) : !payload ? (
            <div className="py-8 flex justify-center"><Spinner label="Preparing the agreement…" /></div>
          ) : payload.agreement && !payload.requires_signature ? (
            <div className="rounded-lg bg-brand-50 p-4 text-sm text-brand-800 space-y-1">
              <p className="font-semibold flex items-center gap-2"><ShieldCheck className="size-4" /> This engagement is already signed.</p>
              <p>Signed by {payload.agreement.signer_name}{payload.agreement.signer_capacity ? ` (${payload.agreement.signer_capacity})` : ''} on {new Date(payload.agreement.accepted_at).toLocaleString()} — agreement {payload.agreement.agreement_version}.</p>
            </div>
          ) : (
            <>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-4 font-sans text-[13px] leading-6 text-slate-700">
                {payload.terms}
              </pre>
              <p className="text-xs text-slate-500">
                On signing we record the exact text above, its SHA-256 digest, your typed signature, account email,
                timestamp, IP address and browser — the same evidence a wet signature provides. Agreement {payload.version}.
              </p>

              <div className="space-y-2.5">
                <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={confirmRead} onChange={(e) => setConfirmRead(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
                  I have read and agree to the Managed Services &amp; Success Fee Agreement, including the Engagement Schedule for this tender.
                </label>
                <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={confirmFee} onChange={(e) => setConfirmFee(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
                  I agree to pay the success fee of <b>{request.success_fee_pct}% of the awarded contract value</b> if this tender is awarded to us, including during the 12-month tail period.
                </label>
                <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={confirmAuthority} onChange={(e) => setConfirmAuthority(e.target.checked)} className="mt-0.5 size-4 accent-brand-600" />
                  I confirm I am authorised to sign and bind {needsCapacity ? 'this organisation' : 'myself / my business'} to this Agreement.
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Full legal name (your signature) *
                  <input
                    value={name} onChange={(e) => setName(e.target.value)} maxLength={160}
                    placeholder="e.g. Tendai Mukono" autoComplete="name"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Capacity {needsCapacity ? '*' : '(optional)'}
                  <input
                    value={capacity} onChange={(e) => setCapacity(e.target.value)} maxLength={160}
                    placeholder={needsCapacity ? 'e.g. Director, Member, Finance Manager' : 'e.g. Owner'}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </label>
              </div>
              {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
            </>
          )}
        </div>

        {payload && !(payload.agreement && !payload.requires_signature) && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button type="button" onClick={sign} disabled={!ready || pending}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700 disabled:opacity-50">
              {pending ? <Loader2 className="size-4 animate-spin" /> : <FileSignature className="size-4" />}
              I Agree and Sign
            </button>
          </div>
        )}
      </Card>
    </div>
  )
}
