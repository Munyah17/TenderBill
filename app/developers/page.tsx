'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Check, Copy, CreditCard, Crown, KeyRound, Loader2, PlugZap, Trash2, Wallet } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY } from '@/components/workspace-ui'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type ApiKeyMetadata = {
  id: string
  name: string
  prefix: string
  scopes: string[]
  last_used_at: string | null
  revoked_at: string | null
  created_at: string
}

const ENDPOINTS = [
  ['GET', '/api/v1', 'Key/workspace metadata', 'Free'],
  ['GET', '/api/v1/tenders?source=egp&limit=200', 'Merged eGP + private tender feed', '$0.01'],
  ['GET', '/api/v1/tenders/{id}', 'eGP detail, or direct-{uuid} private listing', '$0.02'],
  ['POST', '/api/v1/tenders', 'Push a private listing from an ERP (write scope)', '$0.25'],
  ['GET', '/api/v1/awards', 'Latest eGP award notices', '$0.01'],
  ['GET', '/api/v1/bids', 'Workspace bid pipeline', '$0.01'],
  ['GET', '/api/v1/documents', 'Compliance vault metadata', '$0.01'],
  ['GET', '/api/v1/generated-docs', 'BoQ / BoM / invoice / quotation drafts', '$0.01'],
  ['GET', '/api/v1/generated-docs/{id}', 'Full generated document payload', '$0.05'],
] as const

export default function DevelopersPage() {
  const { configured, auth, loading } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <PlugZap className="size-6 text-brand-600" /> API Access
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Connect Tenderpreneur to ERPs, accounting systems, POS software and internal procurement tools.
        </p>
      </div>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">API keys need Supabase — configure it to continue.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user ? (
        <WorkspaceNotice title="Sign in required">
          <Link href="/login?next=/developers" className="text-brand-700 underline">Sign in</Link> to manage API keys.
        </WorkspaceNotice>
      ) : (
        <>
          <ApiWallet />
          <ApiKeyManager />
        </>
      )}
      <ApiDocs />
    </div>
  )
}

type WalletPayload = {
  wallet: { balance: number; lifetimeCredited: number; lifetimeDebited: number }
  ledger: { id: string; kind: string; amount_usd: number; balance_after: number; endpoint: string; reference: string; created_at: string }[]
  rates: Record<string, number>
  trialCredit: number
  topupPresets: readonly number[]
}

// Pre-funded API wallet: balance, top-up checkout (Stripe/Paynow) and the
// append-only usage ledger so developers can see exactly what each call cost.
// Super admins bypass usage billing entirely — they see "Unlimited" instead.
function ApiWallet() {
  const { auth } = useAuth()
  const superAdmin = auth.platformRole === 'super_admin'
  const { data, error, reload } = useWorkspaceData<WalletPayload>('/api/api-wallet')
  const action = useWorkspaceAction()
  const [amount, setAmount] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('paid')) setNotice('Payment received — your wallet is credited as soon as the gateway confirms.')
    else if (params.get('cancelled')) setNotice('Checkout cancelled — no charge was made.')
  }, [])

  function topUp(provider: 'stripe' | 'paynow', usd: number) {
    void action.run(async () => {
      const { redirectUrl } = await workspaceRequest<{ redirectUrl: string }>('/api/payments/checkout', {
        method: 'POST',
        body: { provider, plan: 'api_topup', amount: usd },
      })
      window.location.href = redirectUrl
    })
  }

  const balance = data?.wallet.balance ?? 0
  const low = data !== undefined && balance < 1
  const custom = Number(amount)

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900">
            <Wallet className="size-4 text-brand-600" /> API wallet
          </h2>
          <button type="button" onClick={reload} className="text-xs font-semibold text-brand-700 hover:underline">Refresh</button>
        </div>
        {notice && <p role="status" className="rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-800">{notice}</p>}
        {!data && !error ? <Spinner label="Loading wallet…" /> : data && (
          <>
            {superAdmin ? (
              <div className="rounded-xl bg-slate-800 p-4 text-center">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">API balance</p>
                <p className="text-3xl font-bold text-white">Unlimited</p>
                <p className="mt-1 text-xs text-slate-400">Super admin keys bypass usage billing — no top-up needed.</p>
              </div>
            ) : (
              <>
                <div className={cn('rounded-xl p-4 text-center', low ? 'bg-red-50' : 'bg-emerald-50')}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Balance</p>
                  <p className={cn('text-3xl font-bold', low ? 'text-red-700' : 'text-emerald-800')}>${balance.toFixed(2)}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    ${data.wallet.lifetimeCredited.toFixed(2)} credited · ${data.wallet.lifetimeDebited.toFixed(2)} used
                  </p>
                  {low && <p className="mt-1 text-xs font-semibold text-red-600">Low balance — top up to keep integrations running.</p>}
                </div>
                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-600">Top up — quick amounts (card)</p>
                  <div className="grid grid-cols-4 gap-2">
                    {data.topupPresets.map((usd) => (
                      <button key={usd} type="button" disabled={action.pending} onClick={() => topUp('stripe', usd)}
                        className="rounded-lg border border-slate-200 px-2 py-2.5 text-sm font-bold text-slate-700 hover:border-brand-400 hover:bg-brand-50 disabled:opacity-50">
                        ${usd}
                      </button>
                    ))}
                  </div>
                  <p className="mb-1.5 mt-4 text-xs font-semibold text-slate-600">Custom amount</p>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400">$</span>
                    <input type="number" min={5} max={500} step={1} value={amount} onChange={(e) => setAmount(e.target.value)}
                      placeholder="5 – 500" className={`${WORKSPACE_INPUT} w-full pl-7`} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" disabled={action.pending || !(custom >= 5 && custom <= 500)} onClick={() => topUp('stripe', custom)}
                      className={`${WORKSPACE_BUTTON} inline-flex items-center justify-center gap-1.5 whitespace-nowrap`}>
                      <CreditCard className="size-4" /> Card
                    </button>
                    <button type="button" disabled={action.pending || !(custom >= 5 && custom <= 500)} onClick={() => topUp('paynow', custom)}
                      className={`${WORKSPACE_SECONDARY} whitespace-nowrap px-2`}>
                      Paynow / EcoCash
                    </button>
                  </div>
                  <p className="mt-2 text-[11px] text-slate-400">$5–$500 per top-up. New wallets start with ${data.trialCredit.toFixed(2)} free credit.</p>
                </div>
              </>
            )}
            <WorkspaceError message={action.error} />
          </>
        )}
        <WorkspaceError message={error} />
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Usage & transactions</h2>
          <p className="text-xs text-slate-500">Every billed API call and wallet credit — most recent first.</p>
        </div>
        {!data ? <Spinner /> : !data.ledger.length ? (
          <p className="p-5 text-sm text-slate-500">No wallet activity yet — your first ${data.trialCredit.toFixed(2)} trial credit appears on the first API call.</p>
        ) : (
          <div className="max-h-96 overflow-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2">When</th><th className="px-4 py-2">Type</th><th className="px-4 py-2">Detail</th><th className="px-4 py-2 text-right">Amount</th><th className="px-4 py-2 text-right">Balance</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-slate-500">{new Date(row.created_at).toLocaleString()}</td>
                    <td className="px-4 py-2">
                      <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold uppercase',
                        row.kind === 'debit' ? 'bg-slate-100 text-slate-600' : row.kind === 'trial' ? 'bg-sky-50 text-sky-700' : 'bg-emerald-50 text-emerald-700')}>
                        {row.kind}
                      </span>
                    </td>
                    <td className="max-w-48 truncate px-4 py-2 text-xs text-slate-600">{row.endpoint || row.reference || '—'}</td>
                    <td className={cn('px-4 py-2 text-right text-xs font-semibold', row.kind === 'debit' ? 'text-slate-700' : 'text-emerald-700')}>
                      {row.kind === 'debit' ? '−' : '+'}${Number(row.amount_usd).toFixed(2)}
                    </td>
                    <td className="px-4 py-2 text-right text-xs text-slate-500">${Number(row.balance_after).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

function ApiKeyManager() {
  const { auth, isPro } = useAuth()
  const { data, error, reload } = useWorkspaceData<ApiKeyMetadata[]>('/api/api-keys')
  const action = useWorkspaceAction()
  const [name, setName] = useState('')
  const [writeScope, setWriteScope] = useState(false)
  const [secret, setSecret] = useState('')
  const [copied, setCopied] = useState(false)
  const workspace = auth.activeOrgId ? auth.memberships.find((m) => m.orgId === auth.activeOrgId)?.orgName : 'Personal workspace'

  async function createKey() {
    await action.run(async () => {
      const response = await workspaceRequest<{ key: ApiKeyMetadata; secret: string }>('/api/api-keys', {
        method: 'POST',
        body: { name, scopes: writeScope ? ['read', 'write'] : ['read'] },
      })
      setSecret(response.secret)
      setCopied(false)
      setName('')
      setWriteScope(false)
      reload()
    })
  }

  async function copySecret() {
    await navigator.clipboard.writeText(secret)
    setCopied(true)
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <Card className="space-y-4 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <KeyRound className="size-4 text-brand-600" /> Create API key
        </h2>
        <p className="text-xs text-slate-500">
          Keys are scoped to the active workspace: <b>{workspace}</b>. Store the secret somewhere safe — it is shown once and only its hash is saved.
        </p>
        {!isPro ? (
          <div className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
            <Crown className="mb-2 size-5" />
            API integrations are a paid feature. <Link href="/upgrade" className="font-semibold underline">Upgrade to Pro</Link> to create keys. Existing keys remain listed here for revocation.
          </div>
        ) : (
          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Integration name
              <input className={`${WORKSPACE_INPUT} mt-1.5`} value={name} maxLength={80}
                placeholder="e.g. SAP ERP, Sage, POS sync" onChange={(e) => setName(e.target.value)} />
            </label>
            <label className={cn('flex items-start gap-2 text-sm text-slate-700', !auth.activeOrgId && 'opacity-50')}>
              <input type="checkbox" className="mt-1" checked={writeScope} disabled={!auth.activeOrgId}
                onChange={(e) => setWriteScope(e.target.checked)} />
              <span>
                <b>Write access</b> — allow this key to submit private tender listings.
                {!auth.activeOrgId && <span className="block text-xs text-slate-500">Requires an organisation workspace.</span>}
              </span>
            </label>
            <button type="button" disabled={!name.trim() || action.pending} onClick={createKey}
              className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`}>
              {action.pending && <Loader2 className="size-4 animate-spin" />} Create key
            </button>
          </div>
        )}
        {secret && (
          <div className="rounded-lg border border-brand-200 bg-brand-50 p-3">
            <p className="mb-2 text-xs font-semibold text-brand-900">New API key — copy it now; it will not be shown again.</p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto rounded bg-white px-2.5 py-2 text-xs text-slate-800">{secret}</code>
              <button type="button" onClick={copySecret} className={WORKSPACE_SECONDARY} aria-label="Copy API key">
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
          </div>
        )}
        <WorkspaceError message={action.error} />
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-semibold text-slate-900">Workspace keys</h2>
        </div>
        <WorkspaceError message={error} />
        {!data && !error ? <Spinner label="Loading API keys…" /> : !data?.length ? (
          <p className="p-5 text-sm text-slate-500">No API keys for this workspace yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.map((key) => (
              <div key={key.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">{key.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <code>{key.prefix}…</code> · {key.scopes.join(' + ')} · created {key.created_at.slice(0, 10)}
                    {key.last_used_at && ` · last used ${new Date(key.last_used_at).toLocaleString()}`}
                  </p>
                </div>
                {key.revoked_at ? (
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">Revoked</span>
                ) : (
                  <button type="button" disabled={action.pending}
                    onClick={() => void action.run(async () => { await workspaceRequest(`/api/api-keys/${key.id}`, { method: 'DELETE' }); reload() })}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    <Trash2 className="size-3.5" /> Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function ApiDocs() {
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-semibold text-slate-900">REST API v1</h2>
      <p className="text-sm text-slate-600">
        Authenticate every request with <code>Authorization: Bearer tb_…</code>. Read keys can sync tenders, awards,
        bids, compliance metadata and generated financial documents into external systems. Organisation keys with
        write scope can push private listings into the standard review queue.
      </p>
      <p className="rounded-lg border border-brand-100 bg-brand-50/60 px-3 py-2 text-xs text-brand-900">
        <b>Usage billing:</b> calls debit your workspace's pre-funded wallet at the rates below. Responses return
        <code>402</code> when credit runs out — top up above and calls resume instantly. Every debit is itemised in
        the ledger so ERP polling costs stay predictable.
      </p>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-4 py-2">Method</th><th className="px-4 py-2">Endpoint</th><th className="px-4 py-2">Purpose</th><th className="px-4 py-2 text-right">Cost/call</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {ENDPOINTS.map(([method, endpoint, purpose, cost]) => (
              <tr key={`${method} ${endpoint}`}>
                <td className="px-4 py-2.5"><span className={cn('rounded px-1.5 py-0.5 text-xs font-bold', method === 'GET' ? 'bg-brand-50 text-brand-700' : 'bg-amber-50 text-amber-700')}>{method}</span></td>
                <td className="px-4 py-2.5"><code className="text-xs text-slate-800">{endpoint}</code></td>
                <td className="px-4 py-2.5 text-slate-600">{purpose}</td>
                <td className="px-4 py-2.5 text-right font-mono text-xs text-slate-700">{cost}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-slate-950 p-4 text-xs text-slate-200">
{`curl -H "Authorization: Bearer $TENDERPRENEUR_API_KEY" \\
  "https://tenderpreneur.munya.co.zw/api/v1/tenders?source=egp&limit=100"

curl -X POST -H "Authorization: Bearer $TENDERPRENEUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"ERP listing","procuring_entity":"Ministry","category_names":["Goods"],"contact_email":"procurement@example.com"}' \\
  "https://tenderpreneur.munya.co.zw/api/v1/tenders"`}
      </pre>
    </Card>
  )
}
