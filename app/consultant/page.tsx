'use client'

import Link from 'next/link'
import { BriefcaseBusiness, Handshake } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE } from '@/components/workspace-ui'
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

const NEXT_STEPS: Partial<Record<ManagedStatus, ManagedStatus[]>> = {
  accepted: ['in_progress'],
  in_progress: ['submitted'],
  submitted: ['awarded', 'unsuccessful'],
}

export default function ConsultantDesk() {
  const { configured, loading, auth } = useAuth()

  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
        <BriefcaseBusiness className="size-6" /> Consultant Desk
      </h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">The consultant network needs Supabase — configure it to continue.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user ? (
        <WorkspaceNotice title="Sign in required">
          <Link href="/login?next=/consultant" className="text-brand-700 underline">Sign in</Link> to access your consultant desk.
        </WorkspaceNotice>
      ) : !auth.consultantStatus ? (
        <WorkspaceNotice title="You're not a consultant yet">
          Join our bid consultant network and earn success fees on managed bids you deliver.{' '}
          <Link href="/consultants/join" className="text-brand-700 underline">Apply to join</Link>.
        </WorkspaceNotice>
      ) : auth.consultantStatus === 'pending' ? (
        <WorkspaceNotice title="Application under review">
          The Tenderpreneur team is reviewing your consultant application — you'll get full access once verified.
        </WorkspaceNotice>
      ) : auth.consultantStatus === 'suspended' ? (
        <WorkspaceNotice title="Membership suspended">Contact the Tenderpreneur team for help reinstating your membership.</WorkspaceNotice>
      ) : (
        <AssignedWork />
      )}
    </div>
  )
}

function AssignedWork() {
  const { data, error, reload } = useWorkspaceData<ManagedRequest[]>('/api/managed-requests?assigned=1')
  const action = useWorkspaceAction()

  const patch = (id: string, body: Record<string, unknown>) =>
    void action.run(async () => {
      await workspaceRequest(`/api/managed-requests/${id}`, { method: 'PATCH', body })
      reload()
    })

  return (
    <>
      <WorkspaceError message={error || action.error} />
      {!data && !error && <Spinner label="Loading your engagements…" />}
      {data && !data.length && (
        <WorkspaceNotice title="No engagements yet">
          The platform team assigns managed bid requests to verified consultants — check back soon.
        </WorkspaceNotice>
      )}
      {!!data?.length && (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Tender</th><th>Status</th><th>Platform fee</th><th>Notes</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="font-medium">
                    <Link href={`/tenders/${r.tender_id}`} className="hover:text-brand-700">{r.tender_title || r.tender_id}</Link>
                    <span className="block text-xs text-slate-500">{r.tender_entity} · closes {r.tender_closing || '—'}</span>
                    {r.quote_notes && <span className="mt-1 block max-w-xs whitespace-pre-wrap text-xs text-slate-400">{r.quote_notes}</span>}
                  </td>
                  <td>
                    <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold', STATUS_STYLES[r.status])}>
                      {MANAGED_STATUS_LABELS[r.status]}
                    </span>
                  </td>
                  <td className="text-xs text-slate-600">{r.platform_fee_pct}% of award</td>
                  <td>
                    <ConsultantNotes id={r.id} notes={r.consultant_notes} pending={action.pending} onSave={patch} />
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      {(NEXT_STEPS[r.status] ?? []).map((s) => (
                        <button key={s} className={WORKSPACE_SECONDARY} disabled={action.pending}
                          onClick={() => patch(r.id, { status: s })}>
                          Mark {MANAGED_STATUS_LABELS[s].toLowerCase()}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <p className="flex items-center gap-2 text-xs text-slate-400">
        <Handshake className="size-3.5" />
        Engagements are platform-brokered: the client pays Tenderpreneur, Tenderpreneur pays you less the platform fee.
        Never share direct contact details before an engagement is accepted.
      </p>
    </>
  )
}

function ConsultantNotes({ id, notes, pending, onSave }: {
  id: string
  notes: string
  pending: boolean
  onSave: (id: string, body: Record<string, unknown>) => void
}) {
  return (
    <div className="space-y-1.5">
      <textarea defaultValue={notes} rows={2} aria-label="Progress notes"
        className={`${WORKSPACE_INPUT} min-w-52`} placeholder="Progress notes for the platform team…"
        onBlur={(e) => e.currentTarget.value !== notes && onSave(id, { consultant_notes: e.currentTarget.value })} />
      {pending && <p className="text-xs text-slate-400">Saving…</p>}
    </div>
  )
}
