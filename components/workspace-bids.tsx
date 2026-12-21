'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { ExternalLink, ListChecks, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WorkspaceError } from '@/components/workspace-ui'
import { BID_STATUSES, type BidComment, type BidStatus, type BidTask, type WorkspaceBid } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

function statusLabel(status: BidStatus) {
  return status.replaceAll('_', ' ').replace(/^\w/, (letter) => letter.toUpperCase())
}

export function WorkspaceBids() {
  const { auth, can } = useAuth()
  const { data, error, reload } = useWorkspaceData<WorkspaceBid[]>('/api/bids')
  const action = useWorkspaceAction()
  const [expanded, setExpanded] = useState<string | null>(null)

  function patch(bid: WorkspaceBid, status: BidStatus) {
    void action.run(async () => {
      await workspaceRequest(`/api/bids/${bid.id}`, { method: 'PATCH', body: { status } })
      reload()
    })
  }

  function remove(bid: WorkspaceBid) {
    void action.run(async () => {
      await workspaceRequest(`/api/bids/${bid.id}`, { method: 'DELETE' })
      reload()
    })
  }

  return (
    <div className="workspace-container space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{auth.activeOrgId ? 'Workspace Bids' : 'My Bids'}</h1>
        <p className="text-sm text-slate-500">Manage bid preparation, submissions and team activity.</p>
      </div>
      <WorkspaceError message={error || action.error} />
      {!data ? error ? null : <Spinner label="Loading bids…" /> : !data.length ? (
        <Card className="space-y-2 p-8 text-center">
          <p className="font-medium">No bids in this workspace yet.</p>
          <Link href="/tenders" className="text-sm font-semibold text-brand-700 hover:underline">Browse tenders</Link>
        </Card>
      ) : (
        <Card className="divide-y divide-slate-100">
          {data.map((bid) => (
            <div key={bid.id} className="space-y-4 px-5 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-48 flex-1">
                  <Link className="font-medium hover:text-brand-700" href={`/tenders/${encodeURIComponent(bid.tender_id)}`}>
                    {bid.tender_title || bid.tender_id}
                  </Link>
                  <p className="text-xs text-slate-500">{[bid.tender_entity, bid.tender_closing && `Closes ${bid.tender_closing}`].filter(Boolean).join(' · ')}</p>
                </div>
                <select className={`${WORKSPACE_INPUT} w-auto!`} aria-label={`Status for ${bid.tender_title || bid.tender_id}`}
                  value={bid.status} disabled={!can('bids.edit') || action.pending}
                  onChange={(event) => patch(bid, event.target.value as BidStatus)}>
                  {BID_STATUSES.map((status) => (
                    <option key={status} value={status} disabled={status !== bid.status &&
                      ((status === 'approved' && !can('bids.approve')) || (status === 'submitted' && !can('bids.submit')))}>
                      {statusLabel(status)}
                    </option>
                  ))}
                </select>
                <Link href={`/prepare/${encodeURIComponent(bid.tender_id)}`} className={WORKSPACE_SECONDARY} aria-label="Open preparation">
                  <ExternalLink className="size-4" />
                </Link>
                <button className={`${WORKSPACE_SECONDARY} inline-flex items-center gap-2`} aria-expanded={expanded === bid.id}
                  onClick={() => setExpanded(expanded === bid.id ? null : bid.id)}>
                  <ListChecks className="size-4" /> Tasks & Comments
                </button>
                {(can('bids.delete') || (!bid.org_id && bid.created_by === auth.user?.id)) && (
                  <button aria-label={`Delete ${bid.tender_title || bid.tender_id}`} className={WORKSPACE_SECONDARY} disabled={action.pending}
                    onClick={() => remove(bid)}><Trash2 className="size-4" /></button>
                )}
              </div>
              {expanded === bid.id && <BidActivity bidId={bid.id} />}
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}

function BidActivity({ bidId }: { bidId: string }) {
  const { can } = useAuth()
  const taskUrl = `/api/bids/${bidId}/tasks`
  const commentUrl = `/api/bids/${bidId}/comments`
  const tasks = useWorkspaceData<BidTask[]>(taskUrl)
  const comments = useWorkspaceData<BidComment[]>(commentUrl)
  const action = useWorkspaceAction()
  const editable = can('bids.edit')

  function submit(event: FormEvent<HTMLFormElement>, kind: 'tasks' | 'comments') {
    event.preventDefault()
    const form = event.currentTarget
    const body = Object.fromEntries(new FormData(form))
    void action.run(async () => {
      await workspaceRequest(kind === 'tasks' ? taskUrl : commentUrl, { method: 'POST', body })
      form.reset()
      if (kind === 'tasks') tasks.reload()
      else comments.reload()
    })
  }

  function updateTask(method: 'PATCH' | 'DELETE', body: unknown) {
    void action.run(async () => {
      await workspaceRequest(taskUrl, { method, body })
      tasks.reload()
    })
  }

  return (
    <div className="space-y-4 rounded-lg bg-slate-50 p-4">
      <WorkspaceError message={action.error || tasks.error || comments.error} />
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-3">
          <h3 className="font-semibold">Tasks</h3>
          {!tasks.data && !tasks.error ? <Spinner label="Loading tasks…" /> : tasks.data?.length ? (
            <ul className="space-y-2">
              {tasks.data.map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={task.done} disabled={!editable || action.pending}
                      onChange={(event) => updateTask('PATCH', { taskId: task.id, done: event.target.checked })} />
                    <span className={task.done ? 'text-slate-500 line-through' : undefined}>{task.title}</span>
                    {task.due_date && <span className="text-xs text-slate-500">Due {task.due_date}</span>}
                  </label>
                  {editable && <button className={WORKSPACE_SECONDARY} disabled={action.pending} aria-label={`Delete task ${task.title}`}
                    onClick={() => updateTask('DELETE', { taskId: task.id })}><Trash2 className="size-4" /></button>}
                </li>
              ))}
            </ul>
          ) : !tasks.error && <p className="text-sm text-slate-500">No tasks yet.</p>}
          {editable && (
            <form method="post" onSubmit={(event) => submit(event, 'tasks')} className="flex flex-wrap items-end gap-2">
              <label className="min-w-32 flex-1 text-sm">Task<input className={WORKSPACE_INPUT} name="title" required /></label>
              <label className="text-sm">Due date<input className={WORKSPACE_INPUT} name="due_date" type="date" /></label>
              <button className={WORKSPACE_BUTTON} disabled={action.pending}>Add task</button>
            </form>
          )}
        </section>
        <section className="space-y-3">
          <h3 className="font-semibold">Comments</h3>
          {!comments.data && !comments.error ? <Spinner label="Loading comments…" /> : comments.data?.length ? (
            <ul className="space-y-2">
              {comments.data.map((comment) => (
                <li key={comment.id} className="rounded-lg bg-white p-3 text-sm">
                  <p className="font-medium">{comment.profiles?.full_name || comment.profiles?.email || 'Workspace member'}</p>
                  <time className="text-xs text-slate-500" dateTime={comment.created_at}>{comment.created_at.slice(0, 10)}</time>
                  <p className="whitespace-pre-wrap wrap-break-word">{comment.body}</p>
                </li>
              ))}
            </ul>
          ) : !comments.error && <p className="text-sm text-slate-500">No comments yet.</p>}
          <form method="post" onSubmit={(event) => submit(event, 'comments')} className="space-y-2">
            <label className="block text-sm">Comment<textarea name="body" className={WORKSPACE_INPUT} rows={2} required /></label>
            <button className={WORKSPACE_BUTTON} disabled={action.pending}>Post comment</button>
          </form>
        </section>
      </div>
    </div>
  )
}
