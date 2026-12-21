'use client'

import Link from 'next/link'
import { useState } from 'react'
import { FileSignature, Handshake } from 'lucide-react'
import { ManagedAgreementModal } from '@/components/managed-agreement'
import { Card } from '@/components/ui'
import { WorkspaceError } from '@/components/workspace-ui'
import { MANAGED_STATUS_LABELS, type ManagedRequest, type ManagedStatus } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<ManagedStatus, string> = {
  requested: 'bg-slate-100 text-slate-600',
  quoted: 'bg-amber-50 text-amber-700',
  accepted: 'bg-brand-50 text-brand-700',
  declined: 'bg-red-50 text-red-700',
  in_progress: 'bg-blue-50 text-blue-700',
  submitted: 'bg-indigo-50 text-indigo-700',
  awarded: 'bg-brand-100 text-brand-800',
  unsuccessful: 'bg-red-50 text-red-700',
  cancelled: 'bg-slate-100 text-slate-500',
}

// Statuses that follow a signed acceptance — the agreement should be on file.
const SIGNED_STATUSES: ManagedStatus[] = ['accepted', 'in_progress', 'submitted', 'awarded', 'unsuccessful']

// Lists the signed-in user's (or active org's) managed bid service requests
// with their pipeline status. Accepting a quote requires signing the Managed
// Services & Success Fee Agreement — that signature is what binds the 3% fee.
export function ManagedRequests() {
  const { data, error, reload } = useWorkspaceData<ManagedRequest[]>('/api/managed-requests')
  const { data: usage } = useWorkspaceData<{ used: number; cap: number }>('/api/managed-requests?usage=1')
  const action = useWorkspaceAction()
  const [signing, setSigning] = useState<ManagedRequest | null>(null)
  const [justSigned, setJustSigned] = useState<Record<string, boolean>>({})

  if (error) return <WorkspaceError message={error} />
  if (!data?.length) return null

  const decline = (id: string) =>
    void action.run(async () => {
      await workspaceRequest(`/api/managed-requests/${id}`, { method: 'PATCH', body: { status: 'declined' } })
      reload()
    })

  return (
    <>
      <Card>
        <div className="px-4 py-3 border-b border-slate-100">
          <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
            <Handshake className="w-4 h-4 text-amber-600" />
            Managed Bid Service requests
            {usage && (
              <span className={cn('ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold',
                usage.used >= usage.cap ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600')}>
                {usage.used} of {usage.cap} this month
              </span>
            )}
          </h2>
        </div>
        <div className="divide-y divide-slate-100">
          {data.map((r) => (
            <div key={r.id} className="px-4 py-3 space-y-2">
              <div className="flex items-center gap-3 flex-wrap">
                <Link href={`/tenders/${r.tender_id}`} className="min-w-0 flex-1 text-sm font-medium text-slate-800 hover:text-brand-700 truncate">
                  {r.tender_title || r.tender_id}
                </Link>
                <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', STATUS_STYLES[r.status])}>
                  {MANAGED_STATUS_LABELS[r.status]}
                </span>
              </div>
              <div className="text-xs text-slate-500">
                {r.tender_entity} · success fee {r.success_fee_pct}% of awarded value
              </div>
              {r.quote_notes && (
                <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2.5 whitespace-pre-wrap">{r.quote_notes}</p>
              )}
              {r.status === 'quoted' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <button onClick={() => setSigning(r)} disabled={action.pending}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50">
                    <FileSignature className="size-3.5" /> Review &amp; sign agreement
                  </button>
                  <button onClick={() => decline(r.id)} disabled={action.pending}
                    className="px-3 py-1.5 rounded-md border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                    Decline
                  </button>
                </div>
              )}
              {SIGNED_STATUSES.includes(r.status) && (
                <button onClick={() => setSigning(r)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline">
                  <FileSignature className="size-3.5" />
                  {justSigned[r.id] ? 'Agreement signed' : 'Signed agreement'} — view
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>
      {signing && (
        <ManagedAgreementModal
          request={signing}
          needsCapacity={Boolean(signing.org_id)}
          onClose={() => setSigning(null)}
          onSigned={() => {
            setJustSigned((current) => ({ ...current, [signing.id]: true }))
            setSigning(null)
            reload()
          }}
        />
      )}
    </>
  )
}
