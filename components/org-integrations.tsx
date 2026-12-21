'use client'

import { useState, type FormEvent } from 'react'
import { PlugZap, Send, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/components/auth-provider'
import { Card } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WorkspaceError, WorkspaceNotice } from '@/components/workspace-ui'
import { INTEGRATION_KINDS, INTEGRATION_LABELS, type IntegrationKind } from '@/lib/integration-kinds'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type Integration = {
  id: string
  kind: IntegrationKind
  name: string
  webhook_hint: string
  relay_messages: boolean
  is_active: boolean
  created_at: string
}

const KIND_BADGE: Record<IntegrationKind, string> = {
  slack: 'bg-purple-100 text-purple-700',
  teams: 'bg-blue-100 text-blue-700',
  discord: 'bg-indigo-100 text-indigo-700',
  webhook: 'bg-slate-200 text-slate-700',
}

export function OrgIntegrations() {
  const { can } = useAuth()
  const { data, error, reload } = useWorkspaceData<Integration[]>('/api/org/integrations')
  const action = useWorkspaceAction()
  const mayManage = can('team.manage')
  const [notice, setNotice] = useState('')

  function mutate(method: string, path: string, body: unknown, reset?: HTMLFormElement) {
    setNotice('')
    void action.run(async () => {
      await workspaceRequest(path, { method, body })
      reset?.reset()
      if (body && typeof body === 'object' && 'test' in body) setNotice('Test message sent — check the connected channel.')
      reload()
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    mutate('POST', '/api/org/integrations', {
      kind: fields.get('kind'),
      name: fields.get('name'),
      webhook_url: fields.get('webhook_url'),
      relay_messages: fields.get('relay_messages') === 'on',
    }, form)
  }

  if (error) {
    const isPlan = error.toLowerCase().includes('enterprise')
    return (
      <WorkspaceNotice title={isPlan ? 'Integrations — Enterprise feature' : 'Integrations'}>
        {error}{' '}
        {isPlan && <Link href="/upgrade" className="font-semibold text-brand-700 underline">Upgrade this organisation</Link>}
      </WorkspaceNotice>
    )
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="font-semibold">Workspace integrations</h2>
        <p className="mt-1 text-xs text-slate-500">
          Connect this workspace to the tools your team already uses — paste an incoming-webhook URL from
          Slack, Teams, Discord or any compatible app. New team-chat messages can be relayed there automatically.
          Webhook URLs are stored securely and never shown again.
        </p>
      </div>
      <WorkspaceError message={action.error} />
      {notice && <p role="status" className="text-xs font-semibold text-brand-700">{notice}</p>}

      {data && data.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {data.map((integration) => (
            <li key={integration.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold', KIND_BADGE[integration.kind])}>
                {INTEGRATION_LABELS[integration.kind]}
              </span>
              <div className="min-w-40 flex-1">
                <div className="font-medium">{integration.name}</div>
                <div className="text-xs text-slate-400">{integration.webhook_hint}</div>
              </div>
              {mayManage && (
                <>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <input type="checkbox" checked={integration.relay_messages} disabled={action.pending}
                      onChange={(e) => mutate('PATCH', `/api/org/integrations/${integration.id}`, { relay_messages: e.target.checked })} />
                    Relay chat
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600">
                    <input type="checkbox" checked={integration.is_active} disabled={action.pending}
                      onChange={(e) => mutate('PATCH', `/api/org/integrations/${integration.id}`, { is_active: e.target.checked })} />
                    Active
                  </label>
                  <button className={WORKSPACE_SECONDARY} disabled={action.pending}
                    onClick={() => mutate('PATCH', `/api/org/integrations/${integration.id}`, { test: true })}>
                    <Send className="mr-1 inline h-3.5 w-3.5" /> Test
                  </button>
                  <button className={WORKSPACE_SECONDARY} disabled={action.pending}
                    aria-label={`Remove ${integration.name}`}
                    onClick={() => mutate('DELETE', `/api/org/integrations/${integration.id}`, {})}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : data ? (
        <p className="text-sm text-slate-500">No integrations yet — add one below to push workspace updates into your existing tools.</p>
      ) : null}

      {mayManage && (
        <form onSubmit={submit} className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-[140px_1fr]">
          <label className="text-xs font-semibold text-slate-600">
            App
            <select name="kind" required className={`${WORKSPACE_INPUT} mt-1`} defaultValue="slack">
              {INTEGRATION_KINDS.map((kind) => (
                <option key={kind} value={kind}>{INTEGRATION_LABELS[kind]}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Name
            <input name="name" required maxLength={120} placeholder="e.g. #procurement channel"
              className={`${WORKSPACE_INPUT} mt-1`} />
          </label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            Incoming webhook URL
            <input name="webhook_url" required type="url" placeholder="https://hooks.slack.com/services/…"
              className={`${WORKSPACE_INPUT} mt-1`} />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-2">
            <input name="relay_messages" type="checkbox" defaultChecked /> Relay team-chat messages to this app
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className={WORKSPACE_BUTTON} disabled={action.pending}>
              <PlugZap className="mr-1.5 inline h-4 w-4" /> Connect integration
            </button>
          </div>
        </form>
      )}
      {!mayManage && <p className="text-xs text-slate-400">Only owners and admins can change integrations.</p>}
    </Card>
  )
}
