'use client'

import { useState } from 'react'
import { Building2, Check, Clock, Gavel, X } from 'lucide-react'
import { directSummary, type DirectTender } from '@/lib/direct'
import { timeUntil } from '@/lib/format'
import { useAuth } from '@/components/auth-provider'
import { CategoryBadge, Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WorkspaceTabs, WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE } from '@/components/workspace-ui'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type Tab = 'pending' | 'awaiting_payment' | 'published' | 'rejected'

const STATUS_PILL: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  awaiting_payment: 'bg-orange-50 text-orange-700',
  published: 'bg-brand-50 text-brand-700',
  rejected: 'bg-red-50 text-red-700',
  closed: 'bg-slate-100 text-slate-500',
}

export default function ProcurePage() {
  const { configured, auth, can, loading } = useAuth()
  const { data: listings, error, reload } = useWorkspaceData<DirectTender[]>(
    configured && auth.user && can('procure.manage') ? '/api/tenders/direct' : null,
  )
  const action = useWorkspaceAction()
  const [tab, setTab] = useState<Tab>('pending')
  const [rejecting, setRejecting] = useState('')
  const [reason, setReason] = useState('')

  if (loading) {
    return <div className="p-10 flex justify-center"><Spinner label="Loading procurement review…" /></div>
  }
  if (configured && !auth.user) {
    return <div className="p-4 sm:p-6 max-w-3xl"><WorkspaceNotice title="Sign in required">Sign in with a PRAZ / eGP officer account to review listings.</WorkspaceNotice></div>
  }
  if (!can('procure.manage')) {
    return <div className="p-4 sm:p-6 max-w-3xl"><WorkspaceNotice title="Access restricted">Only PRAZ / eGP officers and platform staff can review direct tender listings.</WorkspaceNotice></div>
  }

  const all = listings ?? []
  const counts = {
    pending: all.filter((l) => l.status === 'pending').length,
    awaiting_payment: all.filter((l) => l.status === 'awaiting_payment').length,
    published: all.filter((l) => l.status === 'published').length,
    rejected: all.filter((l) => l.status === 'rejected').length,
  }
  const rows = all.filter((l) => l.status === tab)

  const patch = (id: string, body: Record<string, unknown>) =>
    action.run(async () => {
      await workspaceRequest(`/api/tenders/direct/${id}`, { method: 'PATCH', body })
      setRejecting('')
      setReason('')
      reload()
    })

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Gavel className="w-6 h-6 text-brand-600" /> Procurement Review
        </h1>
        <p className="text-sm text-slate-500">Review direct tender listings posted by vendors — approve, reject or close them.</p>
      </div>

      <WorkspaceTabs
        items={[
          { id: 'pending' as Tab, label: `Pending (${counts.pending})` },
          { id: 'awaiting_payment' as Tab, label: `Awaiting payment (${counts.awaiting_payment})` },
          { id: 'published' as Tab, label: `Published (${counts.published})` },
          { id: 'rejected' as Tab, label: `Rejected (${counts.rejected})` },
        ]}
        selected={tab}
        onChange={setTab}
      />

      <WorkspaceError message={error || action.error} />

      <Card>
        <div className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead>
              <tr className="text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                <th className="font-medium">Listing</th>
                <th className="font-medium">Organisation</th>
                <th className="font-medium">Closing</th>
                <th className="font-medium">Status</th>
                <th className="font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => {
                const summary = directSummary(row)
                const until = timeUntil(summary.closingTs)
                return (
                  <tr key={row.id} className="align-top">
                    <td className="min-w-64">
                      <div className="font-medium text-slate-800">{row.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <Building2 className="w-3 h-3" /> {row.procuring_entity}
                        {row.reference && <span className="font-mono">· {row.reference}</span>}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {summary.priorityCategories.slice(0, 3).map((c) => <CategoryBadge key={c} id={c} small />)}
                      </div>
                    </td>
                    <td className="text-xs text-slate-600">{row.organizations?.name ?? row.org_id.slice(0, 8)}</td>
                    <td className="whitespace-nowrap">
                      <div className="text-xs text-slate-600">{row.closing_date || '—'}</div>
                      <span className={cn('inline-flex items-center gap-1 mt-1 text-[10px] font-semibold', until.closed ? 'text-slate-400' : until.urgent ? 'text-red-600' : 'text-slate-500')}>
                        <Clock className="w-3 h-3" />{until.label}
                      </span>
                    </td>
                    <td>
                      <span className={cn('px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize', STATUS_PILL[row.status])}>
                        {row.status.replace(/_/g, ' ')}
                      </span>
                      {row.status === 'awaiting_payment' && (
                        <div className="text-[11px] text-orange-700 mt-1">${row.publish_fee_usd} fee unpaid</div>
                      )}
                      {row.status === 'rejected' && row.rejection_reason && (
                        <div className="text-[11px] text-red-600 mt-1 max-w-40">{row.rejection_reason}</div>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        {row.status === 'awaiting_payment' && (
                          <button type="button" disabled={action.pending}
                            onClick={() => void patch(row.id, { fee_paid: true })}
                            className={cn(WORKSPACE_BUTTON, 'inline-flex items-center gap-1')}>
                            <Check className="w-3.5 h-3.5" /> Fee paid — send to review
                          </button>
                        )}
                        {row.status === 'pending' && (
                          <>
                            <button type="button" disabled={action.pending}
                              onClick={() => void patch(row.id, { status: 'published' })}
                              className={cn(WORKSPACE_BUTTON, 'inline-flex items-center gap-1')}>
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            {rejecting === row.id ? (
                              <span className="inline-flex items-center gap-1.5">
                                <input value={reason} onChange={(e) => setReason(e.target.value)}
                                  placeholder="Rejection reason" className={cn(WORKSPACE_INPUT, 'w-44')} />
                                <button type="button" disabled={action.pending || !reason.trim()}
                                  onClick={() => void patch(row.id, { status: 'rejected', rejection_reason: reason.trim() })}
                                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50">
                                  Reject
                                </button>
                                <button type="button" onClick={() => { setRejecting(''); setReason('') }} className={WORKSPACE_SECONDARY}>Cancel</button>
                              </span>
                            ) : (
                              <button type="button" onClick={() => { setRejecting(row.id); setReason('') }}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50">
                                <X className="w-3.5 h-3.5" /> Reject
                              </button>
                            )}
                          </>
                        )}
                        {(row.status === 'pending' || row.status === 'published') && (
                          <button type="button" disabled={action.pending}
                            onClick={() => void patch(row.id, { status: 'closed' })}
                            className={WORKSPACE_SECONDARY}>
                            Close
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    {listings === undefined ? 'Loading listings…' : `No ${tab} listings.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
