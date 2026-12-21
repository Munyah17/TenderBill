'use client'

import { useState, type FormEvent } from 'react'
import { Building2, MailPlus, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { OrgIntegrations } from '@/components/org-integrations'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice, WorkspaceTabs } from '@/components/workspace-ui'
import { hasPermission, isPlatformPermission, ORG_ROLE_LABELS, PERMISSIONS, type OrgRole, type Permission } from '@/lib/permissions'
import { ORG_FIELDS, ORG_ROLES, type Organisation, type OrgWorkspace } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const TABS = [
  { id: 'profile', label: 'Organisation Profile' },
  { id: 'team', label: 'Team & Invites' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'roles', label: 'Role Permissions Matrix' },
] as const
type Tab = (typeof TABS)[number]['id']
const CREATE_FIELDS: (keyof typeof ORG_FIELDS)[] = ['name', 'reg_number', 'tax_number', 'praz_category', 'city', 'contact_person']
const MATRIX_ROLES = ORG_ROLES.filter((role) => role !== 'owner')
const MATRIX_PERMISSIONS = PERMISSIONS.filter((permission) => !isPlatformPermission(permission))

export default function OrgPage() {
  const { configured, auth, loading } = useAuth()
  return (
    <div className="workspace-container space-y-4">
      {!configured ? (
        <WorkspaceNotice title="Team & Org">
          Configure Supabase using <code>.env.example</code> and apply the RBAC migration to create organisations and manage team access.
        </WorkspaceNotice>
      ) : loading ? <Spinner label="Loading workspace…" /> : !auth.user ? (
        <WorkspaceNotice title="Sign in required">Sign in to manage your organisations.</WorkspaceNotice>
      ) : <OrgWorkspaceView key={`${auth.user.id}:${auth.activeOrgId}`} />}
    </div>
  )
}

function OrgWorkspaceView() {
  const { auth, can, refreshAuth, switchOrg } = useAuth()
  const { data, error, reload } = useWorkspaceData<OrgWorkspace>('/api/org')
  const action = useWorkspaceAction()
  const [tab, setTab] = useState<Tab>('profile')
  const [inviteRole, setInviteRole] = useState<OrgRole>('viewer')
  const maySetOwner = auth.orgRole === 'owner'
  const assignableRoles = maySetOwner ? ORG_ROLES : MATRIX_ROLES
  const mayInvite = can('team.invite')
  const mayManage = can('team.manage')

  function mutate(method: string, path: string, body: unknown, refresh = false, reset?: HTMLFormElement) {
    void action.run(async () => {
      await workspaceRequest(path, { method, body })
      reset?.reset()
      reload()
      if (refresh) await refreshAuth()
    })
  }

  function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    mutate('POST', '/api/org/invites', { email: new FormData(form).get('email'), role: inviteRole }, false, form)
  }

  return (
    <>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Building2 className="size-6" /> Team & Org</h1>
      <WorkspaceError message={error || action.error} />
      {!data ? error ? null : <Spinner label="Loading organisation…" /> : (
        <>
          {data.myInvites.length > 0 && (
            <Card className="space-y-3 border-brand-100 bg-brand-50 p-4">
              <h2 className="font-semibold text-brand-900">Incoming invitations</h2>
              {data.myInvites.map((invite) => (
                <div key={invite.id} className="flex items-center justify-between gap-3 text-sm">
                  <span>{invite.organizations?.name ?? invite.org_id} · {ORG_ROLE_LABELS[invite.role]}</span>
                  <button className={WORKSPACE_BUTTON} disabled={action.pending}
                    onClick={() => mutate('POST', '/api/org/invites/accept', { inviteId: invite.id }, true)}>Accept Invite</button>
                </div>
              ))}
            </Card>
          )}
          {!data.activeOrg ? (
            <>
              <OrgProfileForm pending={action.pending} maySetKind={auth.platformRole === 'super_admin' || auth.platformRole === 'platform_admin'}
                onSave={(body) => mutate('POST', '/api/org', body, true)} />
              {auth.memberships.length > 0 && (
                <Card className="space-y-3 p-5">
                  <h2 className="font-semibold">Your organisations</h2>
                  {auth.memberships.map(({ orgId, orgName, role }) => (
                    <div key={orgId} className="flex items-center justify-between gap-3 text-sm">
                      <span>{orgName} · {ORG_ROLE_LABELS[role]}</span>
                      <button className={WORKSPACE_SECONDARY} disabled={action.pending}
                        onClick={() => void action.run(() => switchOrg(orgId))}>Open workspace</button>
                    </div>
                  ))}
                </Card>
              )}
            </>
          ) : (
            <>
              <p className="text-sm text-slate-600">{data.activeOrg.name}</p>
              <WorkspaceTabs items={[...TABS]} selected={tab} onChange={setTab} />
              {tab === 'profile' && <OrgProfileForm org={data.activeOrg} pending={action.pending}
                maySetKind={auth.platformRole === 'super_admin' || auth.platformRole === 'platform_admin'}
                onSave={can('org.profile.edit') ? (body) => mutate('PATCH', '/api/org', body) : undefined} />}
              {tab === 'team' && (
                <Card className="space-y-5 p-5">
                  <h2 className="font-semibold">Team members</h2>
                  <ul className="divide-y divide-slate-100">
                    {data.members.map(({ user_id, role, profiles }) => {
                      const canManageMember = mayManage && (role !== 'owner' || maySetOwner)
                      return (
                        <li key={user_id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                          <div className="min-w-48 flex-1">
                            <div className="font-medium">{profiles?.full_name || profiles?.email || user_id}</div>
                            <div className="text-xs text-slate-500">{profiles?.email}{profiles?.is_active === false ? ' · Inactive' : ''}</div>
                          </div>
                          {canManageMember ? (
                            <select aria-label={`Role for ${profiles?.full_name || profiles?.email || user_id}`} value={role} disabled={action.pending}
                              className={`${WORKSPACE_INPUT} w-auto!`} onChange={(event) => mutate('PATCH', '/api/org/members', { userId: user_id, role: event.target.value }, true)}>
                              {assignableRoles.map((key) => <option key={key} value={key}>{ORG_ROLE_LABELS[key]}</option>)}
                            </select>
                          ) : <span className="text-slate-500">{ORG_ROLE_LABELS[role]}</span>}
                          {(canManageMember || user_id === auth.user?.id) && (
                            <button className={WORKSPACE_SECONDARY} disabled={action.pending}
                              onClick={() => mutate('DELETE', '/api/org/members', { userId: user_id }, true)}>
                              {user_id === auth.user?.id ? 'Leave' : 'Remove'}
                            </button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                  {mayInvite && (
                    <form method="post" onSubmit={submitInvite} className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
                      <label className="flex-1 text-sm">Invite by email<input className={WORKSPACE_INPUT} type="email" name="email" required /></label>
                      <label className="text-sm">Role
                        <select className={WORKSPACE_INPUT} value={inviteRole} onChange={(event) => setInviteRole(event.target.value as OrgRole)}>
                          {assignableRoles.map((key) => <option key={key} value={key}>{ORG_ROLE_LABELS[key]}</option>)}
                        </select>
                      </label>
                      <button className={`${WORKSPACE_BUTTON} inline-flex items-center gap-1.5`} disabled={action.pending}><MailPlus className="size-4" /> Invite</button>
                    </form>
                  )}
                  {(mayInvite || mayManage) && (
                    <div className="space-y-2">
                      <h3 className="text-sm font-semibold">Pending invites</h3>
                      {!data.invites.length && <p className="text-sm text-slate-500">No pending invitations.</p>}
                      {data.invites.map((invite) => (
                        <div key={invite.id} className="flex items-center justify-between gap-3 text-sm">
                          <span>{invite.email} · {ORG_ROLE_LABELS[invite.role]}</span>
                          {mayInvite && (
                            <button className={WORKSPACE_SECONDARY} aria-label={`Revoke invite for ${invite.email}`} disabled={action.pending}
                              onClick={() => mutate('DELETE', '/api/org/invites', { inviteId: invite.id })}><Trash2 className="size-4" /></button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}
              {tab === 'integrations' && <OrgIntegrations />}
              {tab === 'roles' && (
                <RoleMatrix data={data} pending={action.pending} update={maySetOwner || auth.orgRole === 'admin'
                  ? (role, permission, allowed) => mutate('PUT', '/api/org/permissions', { role, permission, allowed }, true) : undefined} />
              )}
            </>
          )}
        </>
      )}
    </>
  )
}

function OrgProfileForm({ org, pending, maySetKind = false, onSave }: {
  org?: Organisation
  pending: boolean
  maySetKind?: boolean
  onSave?: (body: unknown) => void
}) {
  const keys = org ? Object.keys(ORG_FIELDS) as (keyof typeof ORG_FIELDS)[] : CREATE_FIELDS
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const entries = Object.fromEntries(new FormData(event.currentTarget))
    const { business_sectors, ...profile } = entries
    onSave?.({ ...profile, ...(typeof business_sectors === 'string' && { business_sectors: business_sectors.split(',').map((value) => value.trim()).filter(Boolean) }) })
  }
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-semibold">{org ? 'Organisation profile' : 'Create Organisation'}</h2>
      <form method="post" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Organisation type
          <select name="kind" className={WORKSPACE_INPUT} defaultValue={org?.kind ?? 'business'} disabled={!onSave || !maySetKind || pending}>
            <option value="business">Business / private company</option>
            <option value="government">Government entity / parastatal</option>
          </select>
          {!maySetKind && !org && (
            <span className="mt-1 block text-xs font-normal text-slate-500">Government workspaces are verified by Tenderpreneur support.</span>
          )}
        </label>
        <label className="text-sm font-medium">Number of employees
          <input name="employee_count" type="number" min={0} defaultValue={org?.employee_count ?? ''}
            className={WORKSPACE_INPUT} disabled={!onSave || pending} placeholder="e.g. 25" />
        </label>
        {keys.map((key) => (
          <label key={key} className="text-sm font-medium">{ORG_FIELDS[key]}
            <input name={key} defaultValue={org?.[key]} type={key === 'email' ? 'email' : 'text'}
              className={WORKSPACE_INPUT} required={key === 'name'} disabled={!onSave || pending} />
          </label>
        ))}
        {org && (
          <label className="text-sm font-medium sm:col-span-2">Business sectors (comma-separated)
            <input name="business_sectors" className={WORKSPACE_INPUT} defaultValue={org.business_sectors.join(', ')} disabled={!onSave || pending} />
          </label>
        )}
        {onSave && <div className="sm:col-span-2"><button className={WORKSPACE_BUTTON} disabled={pending}>{org ? 'Save profile' : 'Create organisation'}</button></div>}
      </form>
    </Card>
  )
}

function RoleMatrix({ data, pending, update }: {
  data: OrgWorkspace
  pending: boolean
  update?: (role: OrgRole, permission: Permission, allowed: boolean | null) => void
}) {
  const { auth } = useAuth()
  const overrides = Object.fromEntries(data.overrides.map(({ role, permission, allowed }) => [`${role}:${permission}`, allowed]))
  return (
    <Card className="overflow-x-auto">
      <table className={WORKSPACE_TABLE}>
        <caption className="p-4 text-left font-semibold">Effective workspace permissions</caption>
        <thead className="bg-slate-50">
          <tr><th scope="col">Permission</th>{MATRIX_ROLES.map((role) => <th key={role} scope="col">{ORG_ROLE_LABELS[role]}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {MATRIX_PERMISSIONS.map((permission) => (
            <tr key={permission}>
              <th scope="row" className="whitespace-nowrap font-mono text-xs">{permission}</th>
              {MATRIX_ROLES.map((role) => {
                const override = overrides[`${role}:${permission}`]
                const effective = hasPermission({ ...auth, platformRole: null, orgRole: role, orgOverrides: overrides }, permission)
                return (
                  <td key={role} className="whitespace-nowrap">
                    <span className={effective ? 'text-brand-700' : 'text-slate-500'}>{effective ? 'Allow' : 'Deny'}</span>
                    {update && (
                      <select aria-label={`${ORG_ROLE_LABELS[role]} ${permission} override`} className={`${WORKSPACE_INPUT} mt-1`}
                        value={override === undefined ? 'default' : String(override)} disabled={pending}
                        onChange={(event) => update(role, permission, event.target.value === 'default' ? null : event.target.value === 'true')}>
                        <option value="default">Default</option><option value="true">Allow</option><option value="false">Deny</option>
                      </select>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
