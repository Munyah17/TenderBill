'use client'

import { useState } from 'react'
import { RefreshCw, Shield } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice, WorkspaceTabs } from '@/components/workspace-ui'
import { PLATFORM_ROLE_LABELS } from '@/lib/permissions'
import { ADMIN_CONSOLE_PERMS, PLATFORM_ROLES, type AdminData, type AuditEntry, type SyncRun } from '@/lib/workspace'
import { type ScanState } from '@/lib/types'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const TABS = [
  { id: 'users', label: 'Users & Roles' },
  { id: 'organizations', label: 'Organisations' },
  { id: 'syncRuns', label: 'eGP Sync Runs' },
  { id: 'auditLogs', label: 'Audit Log' },
] as const
type Tab = (typeof TABS)[number]['id']

export default function AdminPage() {
  const { configured, loading, auth, can } = useAuth()
  return (
    <div className="max-w-7xl space-y-5 p-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Shield className="size-6" /> Platform Admin</h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase and apply the RBAC migration to use the platform console.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !ADMIN_CONSOLE_PERMS.some(can) ? (
        <WorkspaceNotice title="Access restricted">This console is only available to authorised platform staff.</WorkspaceNotice>
      ) : <AdminConsole key={auth.user.id} />}
    </div>
  )
}

function timestamp(value: string | null) {
  return value ? `${value.slice(0, 10)} ${value.slice(11, 16)} UTC` : '—'
}

function AdminConsole() {
  const { auth, can } = useAuth()
  const { data, error, reload } = useWorkspaceData<AdminData>('/api/admin')
  const [tab, setTab] = useState<Tab>('users')
  const [scanMessage, setScanMessage] = useState('')
  const action = useWorkspaceAction()
  const visible: Record<Tab, boolean> = {
    users: can('admin.users'),
    organizations: can('admin.orgs'),
    syncRuns: can('admin.sync') || can('tenderdata.manage'),
    auditLogs: can('admin.audit'),
  }
  const tabs = TABS.filter(({ id }) => visible[id])
  const selected = visible[tab] ? tab : tabs[0]?.id

  function mutate(body: unknown) {
    void action.run(async () => {
      await workspaceRequest('/api/admin', { method: 'PATCH', body })
      reload()
    })
  }

  function triggerScan() {
    void action.run(async () => {
      setScanMessage('')
      const { scan } = await workspaceRequest<{ scan: ScanState }>('/api/tenders', { method: 'POST', body: { refresh: true } })
      setScanMessage(scan.status === 'scanning' ? 'Scan running. Refresh history for the latest results.' : 'Scan request accepted.')
      reload()
    })
  }

  return (
    <>
      {selected && <WorkspaceTabs items={tabs} selected={selected} onChange={setTab} />}
      <WorkspaceError message={error || action.error} />
      {!data && !error && <Spinner label="Loading platform data…" />}
      {data && selected === 'users' && (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>User</th><th>Platform role</th><th>Plan</th><th>Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.users?.map((user) => {
                const self = auth.user?.id === user.id
                const superAdmin = auth.platformRole === 'super_admin'
                const locked = user.platform_role === 'super_admin' && (!superAdmin || self)
                return (
                  <tr key={user.id}>
                    <td className="font-medium">{user.full_name || user.email}<span className="block text-xs text-slate-500">{user.email}</span></td>
                    <td>
                      <select aria-label={`Platform role for ${user.email}`} className={WORKSPACE_INPUT} value={user.platform_role ?? ''}
                        disabled={action.pending || locked} onChange={(event) => mutate({
                          action: 'update_user', userId: user.id, platform_role: event.target.value || null,
                        })}>
                        <option value="">No platform role</option>
                        {PLATFORM_ROLES.map((role) => (
                          <option key={role} value={role} disabled={role === 'super_admin' && !superAdmin}>{PLATFORM_ROLE_LABELS[role]}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <select aria-label={`Subscription plan for ${user.email}`} className={WORKSPACE_INPUT}
                        value={user.subscription_tier ?? 'free'} disabled={action.pending}
                        onChange={(event) => mutate({
                          action: 'update_user', userId: user.id, subscription_tier: event.target.value,
                        })}>
                        <option value="free">Free</option>
                        <option value="pro">Pro</option>
                      </select>
                    </td>
                    <td><button className={WORKSPACE_SECONDARY} disabled={action.pending || self || locked}
                      aria-label={`${user.is_active ? 'Deactivate' : 'Activate'} ${user.email}`}
                      onClick={() => mutate({ action: 'update_user', userId: user.id, is_active: !user.is_active })}>
                      {user.is_active ? 'Active' : 'Inactive'}
                    </button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!data.users?.length && <p className="p-4 text-sm text-slate-500">No users found.</p>}
        </Card>
      )}
      {data && selected === 'organizations' && (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Organisation</th><th>City</th><th>Plan</th><th>Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.organizations?.map((org) => (
                <tr key={org.id}>
                  <td className="font-medium">{org.name}</td><td>{org.city || '—'}</td>
                  <td>
                    <select aria-label={`Subscription plan for ${org.name}`} className={WORKSPACE_INPUT}
                      value={org.subscription_tier ?? 'free'} disabled={action.pending}
                      onChange={(event) => mutate({
                        action: 'update_org', orgId: org.id, subscription_tier: event.target.value,
                      })}>
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                    </select>
                  </td>
                  <td><button className={WORKSPACE_SECONDARY} disabled={action.pending} aria-label={`${org.is_active ? 'Deactivate' : 'Activate'} ${org.name}`}
                    onClick={() => mutate({ action: 'update_org', orgId: org.id, is_active: !org.is_active })}>
                    {org.is_active ? 'Active' : 'Inactive'}
                  </button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.organizations?.length && <p className="p-4 text-sm text-slate-500">No organisations found.</p>}
        </Card>
      )}
      {data && selected === 'syncRuns' && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`} disabled={action.pending || data.syncRuns?.[0]?.status === 'running'} onClick={triggerScan}>
              <RefreshCw className="size-4" /> Trigger eGP Scan
            </button>
            <button className={WORKSPACE_SECONDARY} onClick={reload}>Refresh history</button>
            {scanMessage && <p role="status" className="text-sm text-slate-600">{scanMessage}</p>}
          </div>
          <SyncHistory rows={data.syncRuns ?? []} />
        </>
      )}
      {data && selected === 'auditLogs' && <AuditHistory rows={data.auditLogs ?? []} />}
    </>
  )
}

function SyncHistory({ rows }: { rows: SyncRun[] }) {
  return (
    <Card className="overflow-x-auto">
      <table className={WORKSPACE_TABLE}>
        <thead className="bg-slate-50"><tr><th>Started</th><th>Finished</th><th>Status</th><th>Pages</th><th>Tenders</th><th>Error</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((run) => (
            <tr key={run.id}>
              <td>{timestamp(run.started_at)}</td><td>{timestamp(run.finished_at)}</td><td>{run.status}</td>
              <td>{run.pages_done} / {run.pages_total}</td><td>{run.tenders_found}</td><td>{run.error || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-4 text-sm text-slate-500">No DB sync runs recorded.</p>}
    </Card>
  )
}

function AuditHistory({ rows }: { rows: AuditEntry[] }) {
  return (
    <Card className="overflow-x-auto">
      <table className={WORKSPACE_TABLE}>
        <thead className="bg-slate-50"><tr><th>Timestamp</th><th>Action</th><th>Entity</th><th>Entity ID</th><th>Details</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((entry) => (
            <tr key={entry.id}>
              <td>{timestamp(entry.created_at)}</td><td>{entry.action}</td><td>{entry.entity || '—'}</td><td>{entry.entity_id || '—'}</td>
              <td><code className="block max-w-xs whitespace-pre-wrap break-all text-xs">{JSON.stringify(entry.meta) ?? '—'}</code></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-4 text-sm text-slate-500">No audit entries recorded.</p>}
    </Card>
  )
}
