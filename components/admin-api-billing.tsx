'use client'

import { useState } from 'react'
import { Banknote, KeyRound, PhoneCall, Wallet } from 'lucide-react'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError } from '@/components/workspace-ui'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type WalletRow = {
  id: string
  balance_usd: number
  lifetime_credited: number
  lifetime_debited: number
  owner_label: string
  workspace: string
  updated_at: string
  usage: { calls: number; spent: number }
}
type KeyRow = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
  owner_label: string
  workspace: string
}
type Payload = {
  wallets: WalletRow[]
  keys: KeyRow[]
  usageByEndpoint: { endpoint: string; calls: number; spent: number }[]
  totals: { calls: number; revenue: number; topups: number; trial: number; debited: number }
}

// Super-admin control over usage-based API billing: all workspace wallets,
// issued keys, endpoint usage and operator actions (revoke / grant credit).
export function AdminApiBilling() {
  const { data, error, reload } = useWorkspaceData<Payload>('/api/admin/api-billing')
  const action = useWorkspaceAction()
  const [adjust, setAdjust] = useState<Record<string, string>>({})
  const [method, setMethod] = useState<Record<string, string>>({})

  function mutate(body: unknown) {
    void action.run(async () => {
      await workspaceRequest('/api/admin/api-billing', { method: 'PATCH', body })
      reload()
    })
  }

  const t = data?.totals

  return (
    <div className="space-y-4">
      <WorkspaceError message={error || action.error} />
      {!data && !error && <Spinner label="Loading API billing…" />}
      {t && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'API revenue', value: `$${t.revenue.toFixed(2)}`, icon: Banknote, sub: `${data.wallets.length} wallets · $${t.trial.toFixed(2)} trial granted` },
            { label: 'Billed calls', value: t.calls.toLocaleString(), icon: PhoneCall, sub: `$${t.debited.toFixed(2)} debited` },
            { label: 'Credit outstanding', value: `$${data.wallets.reduce((s, w) => s + w.balance_usd, 0).toFixed(2)}`, icon: Wallet, sub: 'across all wallets' },
            { label: 'API keys', value: data.keys.filter((k) => !k.revoked_at).length, icon: KeyRound, sub: `${data.keys.length} issued total` },
          ].map((k) => (
            <Card key={k.label} className="p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k.label}</span>
                <k.icon className="h-4 w-4 text-brand-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-slate-900">{k.value}</p>
              <p className="text-xs text-slate-500">{k.sub}</p>
            </Card>
          ))}
        </div>
      )}

      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="overflow-x-auto">
            <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">Usage by endpoint</h3></div>
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Endpoint</th><th>Calls</th><th>Revenue</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.usageByEndpoint.map((u) => (
                  <tr key={u.endpoint}><td><code className="text-xs">{u.endpoint}</code></td><td>{u.calls.toLocaleString()}</td><td>${u.spent.toFixed(2)}</td></tr>
                ))}
                {!data.usageByEndpoint.length && <tr><td colSpan={3} className="p-4 text-sm text-slate-400">No billed calls yet.</td></tr>}
              </tbody>
            </table>
          </Card>

          <Card className="overflow-x-auto">
            <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">API keys</h3></div>
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Key</th><th>Workspace</th><th>Scopes</th><th>Last used</th><th /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.keys.map((k) => (
                  <tr key={k.id} className={cn(k.revoked_at && 'opacity-50')}>
                    <td className="font-medium">{k.name}<span className="block font-mono text-xs font-normal text-slate-400">{k.prefix}…</span></td>
                    <td className="text-xs">{k.owner_label}<span className="block text-slate-400">{k.workspace}</span></td>
                    <td className="text-xs">{k.scopes.join(' + ')}</td>
                    <td className="text-xs text-slate-500">{k.last_used_at ? new Date(k.last_used_at).toLocaleDateString() : 'never'}</td>
                    <td>
                      {k.revoked_at
                        ? <span className="text-xs text-slate-400">Revoked</span>
                        : (
                          <button className={WORKSPACE_SECONDARY} disabled={action.pending}
                            onClick={() => mutate({ action: 'revoke_key', keyId: k.id })}>Revoke</button>
                        )}
                    </td>
                  </tr>
                ))}
                {!data.keys.length && <tr><td colSpan={5} className="p-4 text-sm text-slate-400">No API keys issued.</td></tr>}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      {data && (
        <Card className="overflow-x-auto">
          <div className="border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-800">Wallets</h3>
            <p className="text-xs text-slate-500">Record offline payments (cash / bank transfer) or grant courtesy credit — everything is ledgered and audited.</p>
          </div>
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Workspace</th><th>Balance</th><th>Credited</th><th>Debited</th><th>Calls</th><th>Manual top-up</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.wallets.map((w) => (
                <tr key={w.id}>
                  <td className="font-medium">{w.owner_label}<span className="block text-xs font-normal text-slate-400">{w.workspace}</span></td>
                  <td className={cn('font-semibold', w.balance_usd < 1 ? 'text-red-600' : 'text-emerald-700')}>${w.balance_usd.toFixed(2)}</td>
                  <td className="text-xs text-slate-600">${w.lifetime_credited.toFixed(2)}</td>
                  <td className="text-xs text-slate-600">${w.lifetime_debited.toFixed(2)}</td>
                  <td className="text-xs text-slate-600">{w.usage.calls.toLocaleString()}</td>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <select aria-label={`Payment method for ${w.owner_label}`} value={method[w.id] ?? 'cash'}
                        onChange={(e) => setMethod((m) => ({ ...m, [w.id]: e.target.value }))}
                        className={`${WORKSPACE_INPUT} w-24`}>
                        <option value="cash">Cash</option>
                        <option value="bank_transfer">Bank transfer</option>
                        <option value="other">Other</option>
                        <option value="comp">Comp (free)</option>
                      </select>
                      <input type="number" min={0.5} step={0.5} placeholder="$" value={adjust[w.id] ?? ''}
                        onChange={(e) => setAdjust((a) => ({ ...a, [w.id]: e.target.value }))}
                        className={`${WORKSPACE_INPUT} w-16`} />
                      <button className={WORKSPACE_SECONDARY} disabled={action.pending || !(Number(adjust[w.id]) > 0)}
                        onClick={() => {
                          mutate({ action: 'adjust_wallet', walletId: w.id, amountUsd: Number(adjust[w.id]), method: method[w.id] ?? 'cash' })
                          setAdjust((a) => ({ ...a, [w.id]: '' }))
                        }}>
                        Top up
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!data.wallets.length && <tr><td colSpan={6} className="p-4 text-sm text-slate-400">No wallets yet — they appear on first API use.</td></tr>}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
