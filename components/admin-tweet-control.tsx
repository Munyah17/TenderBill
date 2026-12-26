'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, ExternalLink, Play, RefreshCw, Send, Settings2, XCircle } from 'lucide-react'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError } from '@/components/workspace-ui'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type Settings = { enabled: boolean; max_per_run: number; window_hours: number; include_amount: boolean }
type AwardRow = {
  notice_id: number; tender_id: string; title: string; awardee: string; award_date: string
  contract_amount: string; tweeted_at?: string; tweet_error?: string; first_seen?: string
}
type RunRow = { id: number; started_at: string; finished_at: string | null; triggered_by: string; posted: number; failed: number; skipped: boolean }
type Payload = {
  settings: Settings
  twitterConfigured: boolean
  pending: AwardRow[]
  failed: AwardRow[]
  posted: AwardRow[]
  runs: RunRow[]
}

function ts(value: string | null | undefined) {
  return value ? `${value.slice(0, 10)} ${value.slice(11, 16)}` : '—'
}

export function AdminTweetControl() {
  const { data, error, reload } = useWorkspaceData<Payload>('/api/admin/tweet-control')
  const action = useWorkspaceAction()
  const [form, setForm] = useState<Settings | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (data && !form) setForm(data.settings)
  }, [data, form])

  function mutate(body: Record<string, unknown>, done?: (payload: unknown) => void) {
    void action.run(async () => {
      const payload = await workspaceRequest('/api/admin/tweet-control', { method: 'PATCH', body })
      done?.(payload)
      reload()
    })
  }

  if (!data && !error) return <Spinner label="Loading tweet control…" />

  const pendingCount = data?.pending.length ?? 0
  const failedCount = data?.failed.length ?? 0
  const postedCount = data?.posted.length ?? 0

  return (
    <div className="space-y-4">
      <WorkspaceError message={error || action.error} />

      {!data?.twitterConfigured && (
        <Card className="flex items-start gap-2 border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          X credentials are not configured — set TWITTER_API_KEY, TWITTER_API_SECRET, TWITTER_ACCESS_TOKEN and TWITTER_ACCESS_SECRET in Vercel, then redeploy. Runs will fail until then.
        </Card>
      )}

      {/* Status + run now */}
      <div className="grid gap-4 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-slate-500">Status</p>
          <p className={cn('mt-1 flex items-center gap-1.5 text-lg font-bold', data?.settings.enabled ? 'text-emerald-700' : 'text-slate-500')}>
            {data?.settings.enabled ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
            {data?.settings.enabled ? 'Enabled' : 'Paused'}
          </p>
        </Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Queued</p><p className="mt-1 text-lg font-bold text-slate-900">{pendingCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Posted</p><p className="mt-1 text-lg font-bold text-emerald-700">{postedCount}</p></Card>
        <Card className="p-4"><p className="text-xs text-slate-500">Failed</p><p className={cn('mt-1 text-lg font-bold', failedCount ? 'text-red-600' : 'text-slate-900')}>{failedCount}</p></Card>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`} disabled={action.pending || !data?.twitterConfigured}
          onClick={() => mutate({ action: 'run_now' })}>
          <Play className="size-4" /> Run now
        </button>
        <button className={`${WORKSPACE_SECONDARY} inline-flex items-center gap-2`} onClick={reload} disabled={action.pending}>
          <RefreshCw className="size-4" /> Refresh
        </button>
        <span className="text-xs text-slate-400">Scheduled daily at 07:00 CAT (vercel.json: 0 5 * * * UTC)</span>
      </div>

      {/* Settings */}
      {form && (
        <Card className="p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Settings2 className="size-4 text-brand-600" /> Cron settings</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-4">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-brand-600" checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })} />
              Posting enabled
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-500">Max posts per run</span>
              <input type="number" min={1} max={50} className={WORKSPACE_INPUT} value={form.max_per_run}
                onChange={(e) => setForm({ ...form, max_per_run: Number(e.target.value) })} />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-500">Look-back window (hours)</span>
              <input type="number" min={1} max={336} className={WORKSPACE_INPUT} value={form.window_hours}
                onChange={(e) => setForm({ ...form, window_hours: Number(e.target.value) })} />
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="size-4 accent-brand-600" checked={form.include_amount}
                onChange={(e) => setForm({ ...form, include_amount: e.target.checked })} />
              Include 💰 amount line
            </label>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button className={WORKSPACE_BUTTON} disabled={action.pending}
              onClick={() => mutate({ action: 'update_settings', ...form }, () => { setSaved(true); setTimeout(() => setSaved(false), 2500) })}>
              Save settings
            </button>
            {saved && <span role="status" className="text-xs font-medium text-emerald-700">Saved — applies to the next run</span>}
            <span className="text-xs text-slate-400">Awards older than the window are never posted (backlog protection).</span>
          </div>
        </Card>
      )}

      {/* Failed queue */}
      {failedCount > 0 && (
        <AwardTable title={`Needs attention (${failedCount})`} tone="red" rows={data!.failed} pending={action.pending}
          renderActions={(a) => (
            <>
              <button className={`${WORKSPACE_SECONDARY} text-xs`} disabled={action.pending}
                onClick={() => mutate({ action: 'retry', noticeId: a.notice_id })}>Retry</button>
              <button className="text-xs font-semibold text-slate-500 hover:underline" disabled={action.pending}
                onClick={() => mutate({ action: 'dismiss', noticeId: a.notice_id })}>Dismiss</button>
            </>
          )} />
      )}

      {/* Pending queue */}
      <AwardTable title={`Pending queue (${pendingCount})`} rows={data?.pending ?? []} pending={action.pending}
        empty="Nothing queued — new awards appear here after the next eGP sync."
        renderActions={(a) => (
          <button className="text-xs font-semibold text-slate-500 hover:underline" disabled={action.pending}
            onClick={() => mutate({ action: 'dismiss', noticeId: a.notice_id })}>Skip</button>
        )} />

      {/* Posted */}
      <AwardTable title={`Recently posted (${postedCount})`} rows={data?.posted ?? []} pending={action.pending}
        empty="No awards posted yet." />

      {/* Run history */}
      <Card className="overflow-x-auto">
        <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">Run history</h3></div>
        <table className={WORKSPACE_TABLE}>
          <thead className="bg-slate-50"><tr><th>Started</th><th>Finished</th><th>Trigger</th><th>Posted</th><th>Failed</th><th>Skipped</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.runs ?? []).map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-xs">{ts(r.started_at)}</td>
                <td className="whitespace-nowrap text-xs">{ts(r.finished_at)}</td>
                <td className="text-xs">{r.triggered_by === 'admin' ? 'Manual' : 'Cron'}</td>
                <td className="text-xs text-emerald-700">{r.posted}</td>
                <td className="text-xs text-red-600">{r.failed || '—'}</td>
                <td className="text-xs text-slate-400">{r.skipped ? 'yes' : '—'}</td>
              </tr>
            ))}
            {!data?.runs.length && <tr><td colSpan={6} className="p-4 text-sm text-slate-500">No runs recorded yet.</td></tr>}
          </tbody>
        </table>
      </Card>
    </div>
  )
}

function AwardTable({ title, tone, rows, pending, empty, renderActions }: {
  title: string
  tone?: 'red'
  rows: AwardRow[]
  pending: boolean
  empty?: string
  renderActions?: (a: AwardRow) => React.ReactNode
}) {
  return (
    <Card className="overflow-x-auto">
      <div className={cn('border-b border-slate-100 px-4 py-3', tone === 'red' && 'border-red-100 bg-red-50/50')}>
        <h3 className={cn('flex items-center gap-2 text-sm font-semibold', tone === 'red' ? 'text-red-700' : 'text-slate-800')}>
          <Send className="size-4" /> {title}
        </h3>
      </div>
      {rows.length ? (
        <table className={WORKSPACE_TABLE}>
          <thead className="bg-slate-50"><tr><th>Notice</th><th>Award</th><th>Winner</th><th>Amount</th><th>{'tweeted_at' in (rows[0] ?? {}) ? 'Posted' : 'Seen'}</th>{renderActions && <th />}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((a) => (
              <tr key={a.notice_id}>
                <td className="font-mono text-xs text-slate-500">#{a.notice_id}</td>
                <td className="max-w-xs">
                  <a href={`/tenders/${a.tender_id}`} target="_blank" rel="noreferrer"
                    className="line-clamp-1 font-medium text-slate-800 hover:text-brand-700">
                    {a.title || 'Untitled'} <ExternalLink className="inline size-3 text-slate-400" />
                  </a>
                  {a.tweet_error && <span className="block truncate text-xs text-red-500" title={a.tweet_error}>{a.tweet_error}</span>}
                </td>
                <td className="max-w-40 truncate text-xs text-slate-600">{a.awardee || '—'}</td>
                <td className="whitespace-nowrap text-xs">{a.contract_amount || '—'}</td>
                <td className="whitespace-nowrap text-xs text-slate-500">{ts(a.tweeted_at ?? a.first_seen ?? a.award_date)}</td>
                {renderActions && <td className="space-x-2 whitespace-nowrap text-right">{renderActions(a)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className="p-4 text-sm text-slate-500">{empty ?? 'None.'}</p>}
      {pending && <p className="px-4 pb-3 text-xs text-slate-400">Working…</p>}
    </Card>
  )
}
