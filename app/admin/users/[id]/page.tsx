'use client'

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft, BadgeCheck, Building2, CreditCard, FileText, KeyRound, ListChecks, MonitorSmartphone,
  Printer, ShieldCheck, Smartphone, Trash2, UserCog, UserX, X,
} from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import {
  WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError, WorkspaceNotice,
} from '@/components/workspace-ui'
import { ORG_ROLE_LABELS, PLATFORM_ROLE_LABELS } from '@/lib/permissions'
import { ORG_ROLES, PLATFORM_ROLES } from '@/lib/workspace'
import { cn } from '@/lib/utils'

type Row = Record<string, any>

const BID_STATUSES = ['draft', 'preparing', 'in_review', 'pending_approval', 'approved', 'submitted', 'awarded', 'unsuccessful', 'withdrawn']
const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded', 'cancelled']
const PLAN_OPTIONS = ['free', 'pro', 'managed']
const PLAN_LABELS: Record<string, string> = { free: 'Free', pro: 'Pro', managed: 'Platinum' }

function ts(value: string | null | undefined) {
  return value ? `${value.slice(0, 10)} ${value.slice(11, 16)}` : '—'
}

function Pill({ tone, children }: { tone: 'green' | 'amber' | 'red' | 'slate' | 'dark'; children: React.ReactNode }) {
  const styles = {
    green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-red-50 text-red-600',
    slate: 'bg-slate-100 text-slate-600',
    dark: 'bg-slate-800 text-white',
  }
  return <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', styles[tone])}>{children}</span>
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  )
}

function Section({ title, icon: Icon, children, aside }: {
  title: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode; aside?: React.ReactNode
}) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon className="size-4 text-brand-600" />{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  )
}

export default function AdminUserDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { configured, loading, auth, can } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <Link href="/admin/users" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> All users
      </Link>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to manage platform users.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !can('admin.users') ? (
        <WorkspaceNotice title="Access restricted">User management is only available to authorised platform staff.</WorkspaceNotice>
      ) : <UserDetail key={id} id={id} />}
    </div>
  )
}

function UserDetail({ id }: { id: string }) {
  const { auth } = useAuth()
  const router = useRouter()
  const superAdmin = auth.platformRole === 'super_admin'
  const [data, setData] = useState<Row | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [identity, setIdentity] = useState({ full_name: '', username: '', account_type: 'individual' })
  const [plan, setPlan] = useState({ tier: 'free', expires: '' })
  const [newMember, setNewMember] = useState({ orgId: '', role: 'viewer' })
  const [payment, setPayment] = useState({ purpose: 'pro', method: 'cash', amountUsd: '', note: '', orgId: '' })
  const [recoveryLink, setRecoveryLink] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users/${id}`, { cache: 'no-store' })
      const payload = await res.json()
      if (!res.ok) throw new Error(payload.error || 'Could not load the user')
      setData(payload)
      setIdentity({
        full_name: payload.user.full_name ?? '',
        username: payload.user.username ?? '',
        account_type: payload.user.account_type ?? 'individual',
      })
      setPlan({
        tier: payload.user.subscription_tier ?? 'free',
        expires: payload.user.subscription_expires_at?.slice(0, 10) ?? '',
      })
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the user')
    }
  }, [id])

  useEffect(() => { void load() }, [load])

  async function run(body: Record<string, unknown>, done?: (payload: any) => void) {
    setPending(true)
    setNotice('')
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Update failed')
      done?.(payload)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Update failed')
    } finally {
      setPending(false)
    }
  }

  if (!data && !error) return <Spinner label="Loading user…" />
  if (!data) return <WorkspaceError message={error} />

  const u = data.user as Row
  const self = u.id === auth.user?.id

  return (
    <div className="space-y-5">
      <WorkspaceError message={error} />
      {notice && <Card className="border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</Card>}

      {/* Identity header */}
      <Card className="p-5">
        <div className="flex flex-wrap items-start gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-full bg-brand-50 text-xl font-extrabold text-brand-700">
            {(u.full_name || u.email).slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-bold text-slate-900">{u.full_name || u.email}</h1>
            <p className="truncate text-sm text-slate-500">{u.email}{u.username ? ` · @${u.username}` : ''}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Pill tone={u.subscription_tier === 'free' ? 'slate' : u.subscription_tier === 'pro' ? 'green' : 'amber'}>
                {PLAN_LABELS[u.subscription_tier] ?? u.subscription_tier}
              </Pill>
              <Pill tone={u.is_active ? 'green' : 'red'}>{u.is_active ? 'Active' : 'Inactive'}</Pill>
              {u.platform_role && <Pill tone="dark">{PLATFORM_ROLE_LABELS[u.platform_role as keyof typeof PLATFORM_ROLE_LABELS] ?? u.platform_role}</Pill>}
              <Pill tone="slate">{u.account_type}</Pill>
            </div>
          </div>
          <button onClick={() => window.print()} className={`${WORKSPACE_SECONDARY} no-print inline-flex items-center gap-2`}>
            <Printer className="size-4" /> Print report
          </button>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs sm:grid-cols-4">
          <div><dt className="text-slate-400">Joined</dt><dd className="mt-0.5 font-medium text-slate-700">{ts(u.created_at)}</dd></div>
          <div><dt className="text-slate-400">Last sign-in</dt><dd className="mt-0.5 font-medium text-slate-700">{ts(data.authInfo?.last_sign_in_at)}</dd></div>
          <div><dt className="text-slate-400">Email confirmed</dt><dd className="mt-0.5 font-medium text-slate-700">{ts(data.authInfo?.email_confirmed_at)}</dd></div>
          <div><dt className="text-slate-400">Sign-in methods</dt><dd className="mt-0.5 font-medium text-slate-700">{data.authInfo?.providers?.join(', ') || 'email'}</dd></div>
        </dl>
      </Card>

      {/* Identity editor */}
      <Section title="Identity & personal details" icon={UserCog}
        aside={<button className={WORKSPACE_BUTTON} disabled={pending}
          onClick={() => run({ action: 'update_profile', ...identity, username: identity.username || null }, () => setNotice('Profile updated'))}>
          Save identity</button>}>
        <div className="grid gap-4 p-4 sm:grid-cols-3">
          <Field label="Full name">
            <input className={WORKSPACE_INPUT} value={identity.full_name} onChange={(e) => setIdentity((s) => ({ ...s, full_name: e.target.value }))} />
          </Field>
          <Field label="Username">
            <input className={WORKSPACE_INPUT} value={identity.username} placeholder="lowercase, e.g. munyah"
              onChange={(e) => setIdentity((s) => ({ ...s, username: e.target.value }))} />
          </Field>
          <Field label="Account type">
            <select className={WORKSPACE_INPUT} value={identity.account_type}
              onChange={(e) => setIdentity((s) => ({ ...s, account_type: e.target.value }))}>
              <option value="individual">Individual</option>
              <option value="business">Business</option>
            </select>
          </Field>
        </div>
      </Section>

      {/* Subscription */}
      <Section title="Subscription & billing" icon={CreditCard}
        aside={<button className={WORKSPACE_BUTTON} disabled={pending}
          onClick={() => run({
            action: 'update_profile',
            subscription_tier: plan.tier,
            subscription_expires_at: plan.expires || null,
          }, () => setNotice('Subscription updated'))}>
          Save subscription</button>}>
        <div className="grid gap-4 p-4 sm:grid-cols-3">
          <Field label="Plan override">
            <select className={WORKSPACE_INPUT} value={plan.tier} onChange={(e) => setPlan((s) => ({ ...s, tier: e.target.value }))}>
              {PLAN_OPTIONS.map((t) => <option key={t} value={t}>{PLAN_LABELS[t]}</option>)}
            </select>
          </Field>
          <Field label="Paid access expires (blank = no expiry)">
            <input type="date" className={WORKSPACE_INPUT} value={plan.expires} onChange={(e) => setPlan((s) => ({ ...s, expires: e.target.value }))} />
          </Field>
          <div className="flex items-end text-xs text-slate-400">Plan changes apply instantly. Record cash/manual payments via the payments table below.</div>
        </div>

        {/* Manual payment — cash / bank transfer collected off-app */}
        <div className="border-t border-slate-100 p-4">
          <h3 className="text-xs font-semibold text-slate-700">Record manual payment <span className="font-normal text-slate-400">(cash, bank transfer or other off-app collection)</span></h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
            <Field label="For">
              <select className={WORKSPACE_INPUT} value={payment.purpose}
                onChange={(e) => setPayment((s) => ({ ...s, purpose: e.target.value }))}>
                <option value="pro">Pro plan (activates 31 days)</option>
                <option value="enterprise">Organisation plan (31 days)</option>
                <option value="api_topup">API wallet top-up</option>
              </select>
            </Field>
            {payment.purpose === 'enterprise' && (
              <Field label="Organisation">
                <select className={WORKSPACE_INPUT} value={payment.orgId}
                  onChange={(e) => setPayment((s) => ({ ...s, orgId: e.target.value }))}>
                  <option value="">Select…</option>
                  {data.memberships.map((m: Row) => (
                    <option key={m.org_id} value={m.org_id}>{m.organizations?.name ?? m.org_id.slice(0, 8)}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Method">
              <select className={WORKSPACE_INPUT} value={payment.method}
                onChange={(e) => setPayment((s) => ({ ...s, method: e.target.value }))}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank transfer</option>
                <option value="other">Other</option>
              </select>
            </Field>
            <Field label="Amount (USD)">
              <input type="number" min={1} step="0.01" className={WORKSPACE_INPUT} value={payment.amountUsd}
                onChange={(e) => setPayment((s) => ({ ...s, amountUsd: e.target.value }))} placeholder="25.00" />
            </Field>
            <Field label="Note (optional)">
              <input className={WORKSPACE_INPUT} value={payment.note}
                onChange={(e) => setPayment((s) => ({ ...s, note: e.target.value }))} placeholder="Receipt no., teller…" />
            </Field>
            <div className="flex items-end">
              <button className={WORKSPACE_BUTTON} disabled={pending || !(Number(payment.amountUsd) > 0) || (payment.purpose === 'enterprise' && !payment.orgId)}
                onClick={() => run({
                  action: 'record_payment',
                  purpose: payment.purpose,
                  method: payment.method,
                  amountUsd: Number(payment.amountUsd),
                  note: payment.note || undefined,
                  ...(payment.purpose === 'enterprise' ? { orgId: payment.orgId } : {}),
                }, () => { setNotice(payment.purpose === 'api_topup' ? 'Wallet credited' : 'Payment recorded — plan activated for 31 days'); setPayment((s) => ({ ...s, amountUsd: '', note: '' })) })}>
                Record
              </button>
            </div>
          </div>
        </div>
        {data.payments.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Provider</th><th>Purpose</th><th>Amount</th><th>Status</th><th>Reference</th><th>Date</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.payments.map((p: Row) => (
                  <tr key={p.id}>
                    <td className="capitalize">{p.provider}</td>
                    <td className="capitalize">{p.purpose}</td>
                    <td className="tabular-nums">${Number(p.amount_usd).toFixed(2)}</td>
                    <td>
                      <select aria-label="Payment status" className={WORKSPACE_INPUT} value={p.status} disabled={pending}
                        onChange={(e) => run({ action: 'update_payment', paymentId: p.id, status: e.target.value }, () => setNotice('Payment status updated'))}>
                        {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="max-w-40 truncate font-mono text-xs text-slate-500" title={p.reference}>{p.reference}</td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{ts(p.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {/* Access & security */}
      <Section title="Access & security" icon={ShieldCheck}>
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label={superAdmin ? 'Staff platform role' : 'Staff platform role (super admins only)'}>
            <select className={WORKSPACE_INPUT} value={u.platform_role ?? ''} disabled={pending || !superAdmin || (u.platform_role === 'super_admin' && self)}
              onChange={(e) => run({ action: 'update_profile', platform_role: e.target.value || null }, () => setNotice('Platform role updated'))}>
              <option value="">No staff role</option>
              {PLATFORM_ROLES.map((r) => <option key={r} value={r}>{PLATFORM_ROLE_LABELS[r]}</option>)}
            </select>
          </Field>
          <Field label="Account status">
            <button className={WORKSPACE_SECONDARY} disabled={pending || self}
              onClick={() => run({ action: 'update_profile', is_active: !u.is_active }, () => setNotice(u.is_active ? 'Account deactivated' : 'Account activated'))}>
              {u.is_active ? 'Deactivate account' : 'Activate account'}
            </button>
            {self && <p className="mt-1 text-[10px] text-slate-400">You cannot deactivate yourself</p>}
          </Field>
          <Field label="Password recovery">
            <div className="flex flex-wrap items-center gap-2">
              <button className={WORKSPACE_SECONDARY} disabled={pending}
                onClick={() => run({ action: 'send_recovery' }, (p) => { setRecoveryLink(p.recoveryLink); setNotice('Recovery link generated — share it with the user') })}>
                <KeyRound className="mr-1.5 inline size-3.5" />Generate reset link
              </button>
              {recoveryLink && (
                <button className="text-xs font-semibold text-brand-700 hover:underline"
                  onClick={() => { void navigator.clipboard.writeText(recoveryLink); setNotice('Link copied') }}>
                  Copy link
                </button>
              )}
            </div>
          </Field>
          <Field label="Consultant status">
            {data.consultant ? (
              <select className={WORKSPACE_INPUT} value={data.consultant.status} disabled={pending}
                onChange={(e) => run({ action: 'update_consultant', status: e.target.value }, () => setNotice('Consultant status updated'))}>
                {['pending', 'verified', 'suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            ) : <p className="py-2 text-xs text-slate-400">Not a consultant</p>}
          </Field>
        </div>

        <div className="border-t border-slate-100 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-700"><MonitorSmartphone className="mr-1.5 inline size-3.5" />Bound devices ({data.devices.length})</h3>
            {data.devices.length > 0 && (
              <button className="text-xs font-semibold text-red-600 hover:underline" disabled={pending}
                onClick={() => run({ action: 'revoke_devices' }, () => setNotice('All devices revoked'))}>
                Revoke all
              </button>
            )}
          </div>
          {data.devices.length ? (
            <ul className="mt-2 space-y-1.5">
              {data.devices.map((d: Row) => (
                <li key={d.device_key} className="flex items-center gap-2 text-xs">
                  <Smartphone className="size-3.5 shrink-0 text-slate-400" />
                  <span className="max-w-64 truncate text-slate-600" title={d.user_agent ?? undefined}>{d.user_agent || 'Unknown device'}</span>
                  <span className="shrink-0 text-slate-400">{ts(d.last_seen)}</span>
                  <button className="ml-auto grid size-7 place-items-center rounded text-red-500 hover:bg-red-50" aria-label="Revoke device" disabled={pending}
                    onClick={() => run({ action: 'revoke_devices', device_key: d.device_key }, () => setNotice('Device revoked'))}>
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-slate-400">No bound devices.</p>}
        </div>

        <div className="border-t border-slate-100 p-4">
          <h3 className="text-xs font-semibold text-slate-700"><KeyRound className="mr-1.5 inline size-3.5" />API keys ({data.apiKeys.length})</h3>
          {data.apiKeys.length ? (
            <ul className="mt-2 space-y-1.5">
              {data.apiKeys.map((k: Row) => (
                <li key={k.id} className="flex items-center gap-2 text-xs">
                  <span className="font-medium text-slate-700">{k.name}</span>
                  <span className="font-mono text-slate-400">{k.prefix}…</span>
                  <span className="text-slate-400">{k.scopes.join('+')}</span>
                  {k.revoked_at
                    ? <Pill tone="red">revoked</Pill>
                    : <button className="ml-auto text-xs font-semibold text-red-600 hover:underline" disabled={pending}
                        onClick={() => run({ action: 'revoke_api_key', keyId: k.id }, () => setNotice('API key revoked'))}>Revoke</button>}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-slate-400">No API keys.</p>}
        </div>
      </Section>

      {/* Memberships */}
      <Section title="Organisation memberships" icon={Building2}>
        {data.memberships.length ? (
          <div className="divide-y divide-slate-100">
            {data.memberships.map((m: Row) => (
              <div key={m.org_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-800">{m.organizations?.name ?? m.org_id.slice(0, 8)}</p>
                  <p className="text-xs text-slate-500">
                    {m.organizations?.kind ?? 'business'} · {PLAN_LABELS[m.organizations?.subscription_tier] ?? 'free'} plan · joined {ts(m.created_at)}
                  </p>
                </div>
                <select aria-label="Member role" className={`${WORKSPACE_INPUT} w-40`} value={m.role} disabled={pending}
                  onChange={(e) => run({ action: 'update_membership', orgId: m.org_id, role: e.target.value }, () => setNotice('Membership role updated'))}>
                  {ORG_ROLES.map((r) => <option key={r} value={r}>{ORG_ROLE_LABELS[r]}</option>)}
                </select>
                <button className="text-xs font-semibold text-red-600 hover:underline" disabled={pending}
                  onClick={() => run({ action: 'update_membership', orgId: m.org_id, role: null }, () => setNotice('Removed from organisation'))}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : <p className="p-4 text-sm text-slate-500">Personal workspace only — no organisation memberships.</p>}
        <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 p-4">
          <Field label="Add to organisation">
            <select className={`${WORKSPACE_INPUT} w-56`} value={newMember.orgId} onChange={(e) => setNewMember((s) => ({ ...s, orgId: e.target.value }))}>
              <option value="">Select organisation…</option>
              {data.organizations
                .filter((o: Row) => !data.memberships.some((m: Row) => m.org_id === o.id))
                .map((o: Row) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Role">
            <select className={`${WORKSPACE_INPUT} w-40`} value={newMember.role} onChange={(e) => setNewMember((s) => ({ ...s, role: e.target.value }))}>
              {ORG_ROLES.map((r) => <option key={r} value={r}>{ORG_ROLE_LABELS[r]}</option>)}
            </select>
          </Field>
          <button className={WORKSPACE_BUTTON} disabled={pending || !newMember.orgId}
            onClick={() => run({ action: 'update_membership', orgId: newMember.orgId, role: newMember.role }, () => setNotice('Membership added'))}>
            Add member
          </button>
        </div>
      </Section>

      {/* Bids */}
      <Section title={`Bids (${data.bids.length})`} icon={FileText}>
        {data.bids.length ? (
          <div className="overflow-x-auto">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Tender</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.bids.map((b: Row) => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/tenders/${b.tender_id}`} className="font-medium text-slate-800 hover:text-brand-700 line-clamp-1">{b.tender_title || b.tender_id}</Link>
                      <span className="block text-xs text-slate-500">{b.tender_entity}{b.org_id ? ' · org bid' : ' · personal'}</span>
                    </td>
                    <td>
                      <select aria-label="Bid status" className={WORKSPACE_INPUT} value={b.status} disabled={pending}
                        onChange={(e) => run({ action: 'update_bid', bidId: b.id, status: e.target.value }, () => setNotice('Bid status updated'))}>
                        {BID_STATUSES.map((s) => <option key={s} value={s}>{s.replaceAll('_', ' ')}</option>)}
                      </select>
                    </td>
                    <td className="whitespace-nowrap text-xs text-slate-500">{ts(b.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="p-4 text-sm text-slate-500">No bids yet.</p>}
      </Section>

      {/* Activity summary */}
      <Section title="Activity & records" icon={BadgeCheck}>
        <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Documents', data.documents.length],
            ['Managed requests', data.managedRequests.length],
            ['Watched tenders', data.follows.length],
            ['Saved searches', data.savedSearches.length],
            ['Generated docs', data.generatedDocs.length],
            ['Notifications', data.notificationCount],
          ].map(([label, count]) => (
            <div key={label as string} className="bg-white p-3 text-center">
              <p className="text-lg font-bold tabular-nums text-slate-900">{count}</p>
              <p className="text-[10px] text-slate-500">{label}</p>
            </div>
          ))}
        </div>
        {data.documents.length > 0 && (
          <div className="border-t border-slate-100 p-4">
            <h3 className="text-xs font-semibold text-slate-700">Compliance documents</h3>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {data.documents.map((d: Row) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span className="font-medium">{d.name}</span>
                  <span className="text-slate-400">{d.doc_type} · expires {d.expires_on ?? '—'}{d.file_name ? ' · file attached' : ''}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.managedRequests.length > 0 && (
          <div className="border-t border-slate-100 p-4">
            <h3 className="text-xs font-semibold text-slate-700">Managed bid requests</h3>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {data.managedRequests.map((r: Row) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{r.tender_title || r.tender_id}</span>
                  <Pill tone={r.status === 'awarded' ? 'green' : r.status === 'cancelled' || r.status === 'unsuccessful' ? 'red' : 'slate'}>{r.status}</Pill>
                  <span className="text-slate-400">{ts(r.created_at)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      {/* Audit trail */}
      <Section title="Audit trail" icon={ListChecks}>
        {data.auditLog.length ? (
          <div className="overflow-x-auto">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>When</th><th>Action</th><th>Entity</th><th>Details</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLog.map((a: Row) => (
                  <tr key={a.id}>
                    <td className="whitespace-nowrap text-xs text-slate-500">{ts(a.created_at)}</td>
                    <td className="font-mono text-xs">{a.action}</td>
                    <td className="text-xs">{a.entity}</td>
                    <td className="max-w-72 truncate text-xs text-slate-500" title={JSON.stringify(a.meta)}>{JSON.stringify(a.meta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="p-4 text-sm text-slate-500">No audited actions yet.</p>}
      </Section>

      {/* Danger zone */}
      <Card className="border-red-200">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-red-700"><UserX className="size-4" /> Delete account</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Permanently removes the login and profile. If linked records prevent a hard delete, the account is soft-deleted and deactivated instead. This cannot be undone.
            </p>
            {!superAdmin && u.platform_role && (
              <p className="mt-0.5 text-xs font-medium text-amber-700">Staff accounts can only be deleted by a super administrator.</p>
            )}
          </div>
          <button
            className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            disabled={pending || self || (!superAdmin && !!u.platform_role)}
            onClick={async () => {
              if (!window.confirm(`Permanently delete ${u.email}? This cannot be undone.`)) return
              setPending(true)
              setNotice('')
              try {
                const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' })
                const payload = await res.json().catch(() => ({}))
                if (!res.ok) throw new Error(payload.error || 'Delete failed')
                router.push('/admin/users')
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Delete failed')
                setPending(false)
              }
            }}>
            <Trash2 className="size-4" /> Delete user
          </button>
        </div>
      </Card>

      <PrintReport data={data} />
    </div>
  )
}

// Printable dossier — rendered off-screen, only visible when printing via the
// #print-area rules in globals.css.
function PrintReport({ data }: { data: Row }) {
  const u = data.user as Row
  const rows: [string, string][] = [
    ['Full name', u.full_name || '—'],
    ['Email', u.email],
    ['Username', u.username ? `@${u.username}` : '—'],
    ['Account type', u.account_type],
    ['Plan', PLAN_LABELS[u.subscription_tier] ?? u.subscription_tier],
    ['Paid access expires', u.subscription_expires_at?.slice(0, 10) ?? 'No expiry'],
    ['Staff role', u.platform_role ?? 'none'],
    ['Status', u.is_active ? 'Active' : 'Inactive'],
    ['Joined', ts(u.created_at)],
    ['Last sign-in', ts(data.authInfo?.last_sign_in_at)],
  ]
  return (
    <div id="print-area" className="bid-doc fixed -left-[9999px] top-0 w-[800px] p-8" aria-hidden="true">
      <h1>User Report — {u.full_name || u.email}</h1>
      <p className="muted">Tenderpreneur platform administration · generated {new Date().toLocaleString('en-GB', { timeZone: 'Africa/Harare' })}</p>
      <h2>Identity</h2>
      <table>
        <tbody>{rows.map(([k, v]) => <tr key={k}><th style={{ width: '30%' }}>{k}</th><td>{v}</td></tr>)}</tbody>
      </table>
      <h2>Organisation memberships ({data.memberships.length})</h2>
      {data.memberships.length ? (
        <table>
          <thead><tr><th>Organisation</th><th>Role</th><th>Plan</th><th>Joined</th></tr></thead>
          <tbody>{data.memberships.map((m: Row) => (
            <tr key={m.org_id}><td>{m.organizations?.name ?? m.org_id}</td><td>{ORG_ROLE_LABELS[m.role as keyof typeof ORG_ROLE_LABELS] ?? m.role}</td><td>{m.organizations?.subscription_tier ?? 'free'}</td><td>{ts(m.created_at)}</td></tr>
          ))}</tbody>
        </table>
      ) : <p className="muted">No organisation memberships.</p>}
      <h2>Payments ({data.payments.length})</h2>
      {data.payments.length ? (
        <table>
          <thead><tr><th>Provider</th><th>Purpose</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{data.payments.map((p: Row) => (
            <tr key={p.id}><td>{p.provider}</td><td>{p.purpose}</td><td>${Number(p.amount_usd).toFixed(2)}</td><td>{p.status}</td><td>{ts(p.created_at)}</td></tr>
          ))}</tbody>
        </table>
      ) : <p className="muted">No payments on record.</p>}
      <h2>Activity summary</h2>
      <table>
        <tbody>
          <tr><th style={{ width: '30%' }}>Bids</th><td>{data.bids.length}</td></tr>
          <tr><th>Compliance documents</th><td>{data.documents.length}</td></tr>
          <tr><th>Managed bid requests</th><td>{data.managedRequests.length}</td></tr>
          <tr><th>Watched tenders</th><td>{data.follows.length}</td></tr>
          <tr><th>Generated documents</th><td>{data.generatedDocs.length}</td></tr>
          <tr><th>Bound devices</th><td>{data.devices.length}</td></tr>
        </tbody>
      </table>
      <p className="muted" style={{ marginTop: 24 }}>Confidential — for internal platform administration use only.</p>
    </div>
  )
}
