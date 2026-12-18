'use client'

import type { FormEvent } from 'react'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner, StatCard } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice } from '@/components/workspace-ui'
import { DOCUMENT_TYPES, type VaultDocument } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const DAY = 86_400_000
const DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare', year: 'numeric', month: '2-digit', day: '2-digit' })

export default function DocumentsPage() {
  const { configured, auth, loading, can } = useAuth()
  return (
    <div className="max-w-7xl space-y-5 p-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><ShieldCheck className="size-6" /> Document Vault</h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to track shared compliance documents and expiry dates.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !can('docs.view') ? (
        <WorkspaceNotice title="Access restricted">You do not have permission to view documents in this workspace.</WorkspaceNotice>
      ) : <DocumentVault key={`${auth.user.id}:${auth.activeOrgId}`} />}
    </div>
  )
}

function DocumentVault() {
  const { auth, can } = useAuth()
  const { data, error, reload } = useWorkspaceData<VaultDocument[]>('/api/documents')
  const action = useWorkspaceAction()
  const now = Date.now()
  const today = DATE.format(now)
  const soon = DATE.format(now + 30 * DAY)

  function status({ expires_on }: VaultDocument) {
    if (!expires_on || expires_on > soon) return 'Valid'
    return expires_on < today ? 'Expired' : 'Expiring Soon'
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    void action.run(async () => {
      await workspaceRequest('/api/documents', { method: 'POST', body })
      form.reset()
      reload()
    })
  }

  function remove(id: string) {
    void action.run(async () => {
      await workspaceRequest('/api/documents', { method: 'DELETE', body: { id } })
      reload()
    })
  }

  if (!data && !error) return <Spinner label="Loading documents…" />
  const documents = data ?? []
  const counts = { Valid: 0, 'Expiring Soon': 0, Expired: 0 }
  for (const document of documents) counts[status(document)]++

  return (
    <>
      <WorkspaceError message={error || action.error} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Documents" value={documents.length} />
        <StatCard label="Valid" value={counts.Valid} accent />
        <StatCard label="Expiring Soon" value={counts['Expiring Soon']} sub="Within 30 days" />
        <StatCard label="Expired" value={counts.Expired} />
      </div>
      {can('docs.upload') && (
        <Card className="space-y-4 p-5">
          <h2 className="font-semibold">Add document</h2>
          <form method="post" onSubmit={add} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm">Document type
              <select name="doc_type" className={WORKSPACE_INPUT}>
                {Object.entries(DOCUMENT_TYPES).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
              </select>
            </label>
            <label className="text-sm">Name<input required name="name" className={WORKSPACE_INPUT} /></label>
            <label className="text-sm">Reference<input name="reference" className={WORKSPACE_INPUT} /></label>
            <label className="text-sm">Issued on<input type="date" name="issued_on" className={WORKSPACE_INPUT} /></label>
            <label className="text-sm">Expires on<input type="date" name="expires_on" className={WORKSPACE_INPUT} /></label>
            <div><button className={WORKSPACE_BUTTON} disabled={action.pending}>Add document</button></div>
          </form>
        </Card>
      )}
      {documents.length ? (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Document</th><th>Reference</th><th>Issued</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {documents.map((document) => (
                <tr key={document.id}>
                  <td className="font-medium">{document.name}<span className="block text-xs text-slate-500">{DOCUMENT_TYPES[document.doc_type] ?? document.doc_type}</span></td>
                  <td>{document.reference || '—'}</td><td>{document.issued_on ?? '—'}</td><td>{document.expires_on ?? '—'}</td><td>{status(document)}</td>
                  <td>{(can('compliance.manage') || document.user_id === auth.user?.id) && (
                    <button disabled={action.pending} className={WORKSPACE_SECONDARY} aria-label={`Delete ${document.name}`} onClick={() => remove(document.id)}><Trash2 className="size-4" /></button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <Card className="p-6 text-sm text-slate-500">No compliance documents in this workspace.</Card>}
    </>
  )
}
