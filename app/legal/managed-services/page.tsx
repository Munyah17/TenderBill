import type { Metadata } from 'next'
import { FileSignature } from 'lucide-react'
import { masterTermsText, MANAGED_AGREEMENT_DATE, MANAGED_AGREEMENT_VERSION } from '@/lib/managed-agreements'

export const metadata: Metadata = {
  title: 'Managed Services & Success Fee Agreement — Tenderpreneur',
  description: 'The current version of the agreement signed when accepting a Platinum managed bid engagement.',
}

// Public copy of the current agreement version. Each signed engagement stores
// this exact text (plus its Schedule A) verbatim with the signature record.
export default function ManagedServicesAgreementPage() {
  return (
    <main className="bg-slate-100">
      <div className="site-container py-10">
        <div className="flex items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-amber-500/15 text-amber-700">
            <FileSignature className="size-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Managed Services &amp; Success Fee Agreement</h1>
            <p className="mt-1 text-sm text-slate-500">
              Version {MANAGED_AGREEMENT_VERSION} · effective {MANAGED_AGREEMENT_DATE}. This is the text signed
              electronically when a Platinum client accepts a managed bid engagement.
            </p>
          </div>
        </div>
        <pre className="mt-6 whitespace-pre-wrap rounded-2xl border border-slate-200 bg-white p-6 font-sans text-sm leading-6 text-slate-700 shadow-sm sm:p-8">
          {masterTermsText()}
        </pre>
        <p className="mt-4 text-xs text-slate-400">
          A signed copy — including the tender-specific Engagement Schedule, signatory details and acceptance
          timestamp — is generated and permanently recorded each time a quote is accepted on the platform.
        </p>
      </div>
    </main>
  )
}
