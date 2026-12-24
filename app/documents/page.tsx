'use client'

import type { FormEvent } from 'react'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { Crown, Download, Paperclip, ShieldCheck, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner, StatCard } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice } from '@/components/workspace-ui'
import { DOCUMENT_TYPES, type VaultDocument } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const DAY = 86_400_000
const DATE = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare', year: 'numeric', month: '2-digit', day: '2-digit' })

function fileSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function DocumentsPage() {
  const { configured, auth, loading, can } = useAuth()
  return (
    <div className="workspace-container space-y-5">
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
  const { auth, can, isPro } = useAuth()
  const { data, error, reload } = useWorkspaceData<VaultDocument[]>('/api/documents')
  const action = useWorkspaceAction()
  const fileInput = useRef<HTMLInputElement>(null)
  const [attachTo, setAttachTo] = useState<string | null>(null)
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
    const file = (form.elements.namedItem('file') as HTMLInputElement | null)?.files?.[0]
    void action.run(async () => {
      if (file) {
        const body = new FormData(form)
        await workspaceRequest('/api/documents/file', { method: 'POST', body })
      } else {
        await workspaceRequest('/api/documents', { method: 'POST', body: Object.fromEntries(new FormData(form)) })
      }
      form.reset()
      reload()
    })
  }

  function attachFile(docId: string | null) {
    setAttachTo(docId)
    if (docId) fileInput.current?.click()
  }

  function onAttachPicked(file: File | undefined) {
    if (!file || !attachTo) return
    const body = new FormData()
    body.set('doc_id', attachTo)
    body.set('file', file)
    void action.run(async () => {
      await workspaceRequest('/api/documents/file', { method: 'POST', body })
      reload()
    }).finally(() => setAttachTo(null))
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
      <input ref={fileInput} type="file" hidden
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv"
        onChange={(e) => onAttachPicked(e.currentTarget.files?.[0])} />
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
            {isPro && (
              <label className="text-sm">File (optional, max 10 MB)
                <input type="file" name="file" className={WORKSPACE_INPUT}
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv" />
              </label>
            )}
            <div><button className={WORKSPACE_BUTTON} disabled={action.pending}>Add document</button></div>
          </form>
          {!isPro && (
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Crown className="size-3.5 text-amber-500" />
              Tracking expiry is free —{' '}
              <Link href="/upgrade" className="font-medium text-brand-700 underline">upgrade to Pro</Link>{' '}
              to store the actual scans and PDFs on file here.
            </p>
          )}
        </Card>
      )}
      {documents.length ? (
        <Card>
          {/* Mobile: stacked cards — the 7-column table doesn't fit phones */}
          <div className="divide-y divide-slate-100 md:hidden">
            {documents.map((document) => {
              const s = status(document)
              return (
                <div key={document.id} className="px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{document.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {DOCUMENT_TYPES[document.doc_type] ?? document.doc_type}
                        {document.reference ? ` · ${document.reference}` : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      s === 'Valid' ? 'bg-emerald-50 text-emerald-700'
                        : s === 'Expiring Soon' ? 'bg-amber-50 text-amber-700'
                          : 'bg-red-50 text-red-700'
                    }`}>{s}</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    Issued {document.issued_on ?? '—'} · Expires {document.expires_on ?? '—'}
                  </p>
                  <div className="mt-2.5 flex items-center gap-2">
                    {document.file_name ? (
                      <a href={`/api/documents/${document.id}/file`}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1.5 text-[11px] font-semibold text-brand-700">
                        <Download className="size-3" /> {document.file_name}
                        <span className="font-normal text-slate-400">{fileSize(document.file_size)}</span>
                      </a>
                    ) : (
                      <span className="text-xs text-slate-400">No file attached</span>
                    )}
                    <span className="ml-auto flex items-center gap-1">
                      {isPro && can('docs.upload') && (
                        <button type="button" disabled={action.pending}
                          aria-label={document.file_name ? `Replace file for ${document.name}` : `Attach file to ${document.name}`}
                          className="grid size-9 place-items-center rounded-md border border-slate-200 text-slate-500"
                          onClick={() => attachFile(document.id)}>
                          <Paperclip className="size-4" />
                        </button>
                      )}
                      {(can('compliance.manage') || document.user_id === auth.user?.id) && (
                        <button type="button" disabled={action.pending} aria-label={`Delete ${document.name}`}
                          className="grid size-9 place-items-center rounded-md border border-slate-200 text-slate-400"
                          onClick={() => remove(document.id)}>
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="overflow-x-auto hidden md:block">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Document</th><th>Reference</th><th>Issued</th><th>Expires</th><th>Status</th><th>File</th><th>Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {documents.map((document) => (
                <tr key={document.id}>
                  <td className="font-medium">{document.name}<span className="block text-xs text-slate-500">{DOCUMENT_TYPES[document.doc_type] ?? document.doc_type}</span></td>
                  <td>{document.reference || '—'}</td><td>{document.issued_on ?? '—'}</td><td>{document.expires_on ?? '—'}</td><td>{status(document)}</td>
                  <td className="text-xs">
                    {document.file_name ? (
                      <span className="inline-flex items-center gap-1.5">
                        <a href={`/api/documents/${document.id}/file`} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                          <Download className="size-3.5" /> {document.file_name}
                        </a>
                        <span className="text-slate-400">{fileSize(document.file_size)}</span>
                      </span>
                    ) : '—'}
                    {isPro && can('docs.upload') && (
                      <button type="button" disabled={action.pending}
                        aria-label={document.file_name ? `Replace file for ${document.name}` : `Attach file to ${document.name}`}
                        title={document.file_name ? 'Replace file' : 'Attach file'}
                        className="ml-2 inline-flex items-center gap-1 text-slate-500 hover:text-brand-700 disabled:opacity-50"
                        onClick={() => attachFile(document.id)}>
                        <Paperclip className="size-3.5" />
                      </button>
                    )}
                  </td>
                  <td>{(can('compliance.manage') || document.user_id === auth.user?.id) && (
                    <button disabled={action.pending} className={WORKSPACE_SECONDARY} aria-label={`Delete ${document.name}`} onClick={() => remove(document.id)}><Trash2 className="size-4" /></button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      ) : <Card className="p-4 sm:p-6 text-sm text-slate-500">No compliance documents in this workspace.</Card>}
    </>
  )
}
