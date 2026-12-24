'use client'

import { useState } from 'react'
import Link from 'next/link'
import { RefreshCw, Shield } from 'lucide-react'
import { MANAGED_STATUS_LABELS, MANAGED_STATUSES, type ConsultantProfile, type ManagedRequest } from '@/lib/workspace'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice, WorkspaceTabs } from '@/components/workspace-ui'
import { PLATFORM_ROLE_LABELS } from '@/lib/permissions'
import { AdminHeroBanners } from '@/components/admin-hero-banners'
import { AdminAnalytics } from '@/components/admin-analytics'
import { AdminApiBilling } from '@/components/admin-api-billing'
import { ADMIN_CONSOLE_PERMS, PLATFORM_ROLES, type AdminData, type AuditEntry, type SyncRun } from '@/lib/workspace'
import { type ScanState } from '@/lib/types'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const TABS = [
  { id: 'analytics', label: 'Analytics & Leads' },
  { id: 'apiBilling', label: 'API Billing' },
  { id: 'users', label: 'Users & Roles' },
  { id: 'organizations', label: 'Organisations' },
  { id: 'managedRequests', label: 'Managed Bids' },
  { id: 'syncRuns', label: 'eGP Sync Runs' },
  { id: 'heroBanners', label: 'Hero Banners' },
  { id: 'auditLogs', label: 'Audit Log' },
] as const
type Tab = (typeof TABS)[number]['id']

export default function AdminPage() {
  const { configured, loading, auth, can } = useAuth()
  return (
    <div className="workspace-container space-y-5">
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
    analytics: can('admin.users'),
    apiBilling: can('admin.users'),
    users: can('admin.users'),
    organizations: can('admin.orgs'),
    managedRequests: can('admin.users') || can('admin.support'),
    syncRuns: can('admin.sync') || can('tenderdata.manage'),
    heroBanners: can('admin.content'),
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
      {data && selected === 'analytics' && <AdminAnalytics />}
      {data && selected === 'apiBilling' && <AdminApiBilling />}
      {data && selected === 'users' && (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>User</th><th>Platform role</th><th>Plan</th><th>Status</th><th>Bound devices</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.users?.map((user) => {
                const self = auth.user?.id === user.id
                const superAdmin = auth.platformRole === 'super_admin'
                const locked = !superAdmin || (user.platform_role === 'super_admin' && self)
                const devices = (data.userDevices ?? []).filter((d) => d.user_id === user.id)
                return (
                  <tr key={user.id}>
                    <td className="font-medium">
                      <Link href={`/admin/users/${user.id}`} className="text-brand-700 hover:underline">{user.full_name || user.email}</Link>
                      <span className="block text-xs text-slate-500">{user.email}</span>
                    </td>
                    <td>
                      <select aria-label={`Platform role for ${user.email}`} className={WORKSPACE_INPUT} value={user.platform_role ?? ''}
                        disabled={action.pending || locked} title={locked && !superAdmin ? 'Only super administrators manage staff roles' : undefined}
                        onChange={(event) => mutate({
                          action: 'update_user', userId: user.id, platform_role: event.target.value || null,
                        })}>
                        <option value="">No platform role</option>
                        {PLATFORM_ROLES.map((role) => (
                          <option key={role} value={role}>{PLATFORM_ROLE_LABELS[role]}</option>
                        ))}
                      </select>
                      {!superAdmin && <span className="block text-[10px] text-slate-400">Super admins only</span>}
                    </td>
                    <td>
                      <select aria-label={`Subscription plan for ${user.email}`} className={WORKSPACE_INPUT}
                        value={user.subscription_tier ?? 'free'} disabled={action.pending}
                        onChange={(event) => mutate({
                          action: 'update_user', userId: user.id, subscription_tier: event.target.value,
                        })}>
                        <option value="free">Free</option>
                        <option value="pro">Pro</option>
                        <option value="managed">Platinum</option>
                      </select>
                    </td>
                    <td><button className={WORKSPACE_SECONDARY} disabled={action.pending || self || locked}
                      aria-label={`${user.is_active ? 'Deactivate' : 'Activate'} ${user.email}`}
                      onClick={() => mutate({ action: 'update_user', userId: user.id, is_active: !user.is_active })}>
                      {user.is_active ? 'Active' : 'Inactive'}
                    </button></td>
                    <td>
                      {!devices.length ? <span className="text-xs text-slate-400">—</span> : (
                        <div className="space-y-1">
                          {devices.map((device) => (
                            <div key={device.device_key} className="flex items-center gap-2 text-xs">
                              <span className="max-w-44 truncate" title={device.user_agent ?? undefined}>
                                {device.user_agent || 'Unknown device'}
                              </span>
                              <span className="shrink-0 text-slate-400">{timestamp(device.last_seen)}</span>
                              <button className="shrink-0 rounded px-1 font-semibold text-red-600 hover:bg-red-50"
                                aria-label={`Revoke device for ${user.email}`} disabled={action.pending}
                                onClick={() => mutate({ action: 'revoke_devices', userId: user.id, device_key: device.device_key })}>
                                ✕
                              </button>
                            </div>
                          ))}
                          <button className="text-xs font-semibold text-brand-700 hover:underline" disabled={action.pending}
                            onClick={() => mutate({ action: 'revoke_devices', userId: user.id })}>
                            Revoke all devices
                          </button>
                        </div>
                      )}
                    </td>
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
            <thead className="bg-slate-50"><tr><th>Organisation</th><th>Type</th><th>City</th><th>Plan</th><th>Status</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.organizations?.map((org) => (
                <tr key={org.id}>
                  <td className="font-medium">{org.name}
                    {org.employee_count != null && <span className="block text-xs text-slate-400">{org.employee_count} employees</span>}
                  </td>
                  <td>
                    <select aria-label={`Organisation type for ${org.name}`} className={WORKSPACE_INPUT}
                      value={org.kind ?? 'business'} disabled={action.pending}
                      onChange={(event) => mutate({
                        action: 'update_org', orgId: org.id, kind: event.target.value,
                      })}>
                      <option value="business">Business</option>
                      <option value="government">Government</option>
                    </select>
                  </td>
                  <td>{org.city || '—'}</td>
                  <td>
                    <select aria-label={`Subscription plan for ${org.name}`} className={WORKSPACE_INPUT}
                      value={org.subscription_tier ?? 'free'} disabled={action.pending}
                      onChange={(event) => mutate({
                        action: 'update_org', orgId: org.id, subscription_tier: event.target.value,
                      })}>
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="managed">Platinum</option>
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
      {data && selected === 'heroBanners' && <AdminHeroBanners />}
      {data && selected === 'managedRequests' && (
        <>
          <ConsultantRoster rows={data.consultants ?? []} pending={action.pending}
            onPatch={(id, body) => void action.run(async () => {
              await workspaceRequest(`/api/consultants/${id}`, { method: 'PATCH', body })
              reload()
            })} />
          <ManagedBidRequests rows={data.managedRequests ?? []} consultants={data.consultants ?? []}
            pending={action.pending}
            onPatch={(id, body) => void action.run(async () => {
              await workspaceRequest(`/api/managed-requests/${id}`, { method: 'PATCH', body })
              reload()
            })} />
        </>
      )}
      {data && selected === 'auditLogs' && <AuditHistory rows={data.auditLogs ?? []} />}
    </>
  )
}

const CONSULTANT_STATUS_OPTIONS = ['pending', 'verified', 'suspended'] as const

function ConsultantRoster({ rows, pending, onPatch }: {
  rows: ConsultantProfile[]
  pending: boolean
  onPatch: (id: string, body: Record<string, unknown>) => void
}) {
  return (
    <Card className="overflow-x-auto">
      <div className="border-b border-slate-100 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">Consultant network</h2>
        <p className="text-xs text-slate-500">Verify consultants before assigning them managed bid engagements.</p>
      </div>
      <table className={WORKSPACE_TABLE}>
        <thead className="bg-slate-50"><tr><th>Consultant</th><th>Specialisation</th><th>Rate card</th><th>Status</th></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((c) => (
            <tr key={c.user_id}>
              <td className="font-medium">{c.display_name}<span className="block text-xs text-slate-400">{c.user_id.slice(0, 8)}…</span></td>
              <td className="text-xs text-slate-600">{c.specialisation}</td>
              <td className="max-w-xs whitespace-pre-wrap text-xs text-slate-500">{c.rate_notes || '—'}</td>
              <td>
                <select aria-label={`Status for ${c.display_name}`} className={WORKSPACE_INPUT}
                  value={c.status} disabled={pending}
                  onChange={(e) => onPatch(c.user_id, { status: e.target.value })}>
                  {CONSULTANT_STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-4 text-sm text-slate-500">No consultant applications yet.</p>}
    </Card>
  )
}

function ManagedBidRequests({ rows, consultants, pending, onPatch }: {
  rows: ManagedRequest[]
  consultants: ConsultantProfile[]
  pending: boolean
  onPatch: (id: string, body: Record<string, unknown>) => void
}) {
  const [edits, setEdits] = useState<Record<string, { success_fee_pct: string; platform_fee_pct: string; quote_notes: string }>>({})
  const verified = consultants.filter((c) => c.status === 'verified')
  return (
    <Card className="overflow-x-auto">
      <table className={WORKSPACE_TABLE}>
        <thead className="bg-slate-50"><tr><th>Tender</th><th>Client</th><th>Status</th><th>Consultant</th><th>Client fee %</th><th>Platform fee %</th><th>Quote notes</th><th /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => {
            const edit = edits[r.id] ?? {
              success_fee_pct: String(r.success_fee_pct),
              platform_fee_pct: String(r.platform_fee_pct),
              quote_notes: r.quote_notes,
            }
            const setEdit = (patch: Partial<typeof edit>) =>
              setEdits((e) => ({ ...e, [r.id]: { ...edit, ...patch } }))
            return (
              <tr key={r.id} className="align-top">
                <td className="font-medium">
                  <a href={`/tenders/${r.tender_id}`} className="hover:text-brand-700">{r.tender_title || r.tender_id}</a>
                  <span className="block text-xs text-slate-500">{r.tender_entity} · closes {r.tender_closing || '—'}</span>
                </td>
                <td className="text-xs text-slate-600">{r.org_id ? `Org ${r.org_id.slice(0, 8)}…` : `User ${r.user_id.slice(0, 8)}…`}
                  {r.message && <span className="block max-w-xs whitespace-pre-wrap text-slate-400 mt-1">{r.message}</span>}
                </td>
                <td>
                  <select aria-label={`Status for ${r.tender_title || r.tender_id}`} className={WORKSPACE_INPUT}
                    value={r.status} disabled={pending}
                    onChange={(event) => onPatch(r.id, { status: event.target.value })}>
                    {MANAGED_STATUSES.map((s) => <option key={s} value={s}>{MANAGED_STATUS_LABELS[s]}</option>)}
                  </select>
                </td>
                <td>
                  <select aria-label="Assigned consultant" className={WORKSPACE_INPUT}
                    value={r.assigned_consultant ?? ''} disabled={pending}
                    onChange={(e) => onPatch(r.id, { assigned_consultant: e.target.value || null })}>
                    <option value="">Internal team</option>
                    {verified.map((c) => <option key={c.user_id} value={c.user_id}>{c.display_name}</option>)}
                  </select>
                </td>
                <td>
                  <input type="number" min={0} max={100} step={0.5} className={`${WORKSPACE_INPUT} w-20 text-right`}
                    value={edit.success_fee_pct} onChange={(e) => setEdit({ success_fee_pct: e.target.value })} />
                </td>
                <td>
                  <input type="number" min={0} max={100} step={0.5} className={`${WORKSPACE_INPUT} w-20 text-right`}
                    value={edit.platform_fee_pct} onChange={(e) => setEdit({ platform_fee_pct: e.target.value })} />
                </td>
                <td>
                  <textarea rows={2} className={`${WORKSPACE_INPUT} min-w-52`} placeholder="Terms, disbursements, scope…"
                    value={edit.quote_notes} onChange={(e) => setEdit({ quote_notes: e.target.value })} />
                </td>
                <td>
                  <button className={WORKSPACE_SECONDARY} disabled={pending}
                    onClick={() => onPatch(r.id, {
                      status: 'quoted',
                      success_fee_pct: parseFloat(edit.success_fee_pct) || 0,
                      platform_fee_pct: parseFloat(edit.platform_fee_pct) || 0,
                      quote_notes: edit.quote_notes,
                    })}>
                    Send quote
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!rows.length && <p className="p-4 text-sm text-slate-500">No managed service requests yet.</p>}
    </Card>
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
