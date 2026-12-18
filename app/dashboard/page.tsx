'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, ArrowRight, Banknote, Building2, Clock, FileCheck2, FolderKanban,
  Gavel, Landmark, LayoutDashboard, Megaphone, PieChart, Shield, Sparkles, TrendingUp, Trophy,
} from 'lucide-react'
import { PRIORITY_CATEGORIES } from '@/lib/categories'
import { recommendTenders } from '@/lib/analysis'
import { useTenders } from '@/lib/client'
import type { DirectTender } from '@/lib/direct'
import { timeUntil } from '@/lib/format'
import type { FxRate } from '@/lib/fx'
import type { AwardNotice } from '@/lib/types'
import { EMPTY_PREFERENCES, type GeneratedDoc, type TenderPreferences } from '@/lib/tools'
import type { ManagedRequest, OrgWorkspace, VaultDocument, WorkspaceBid } from '@/lib/workspace'
import { useAuth } from '@/components/auth-provider'
import { CATEGORY_ICONS, Card, CategoryBadge, Spinner, StatCard } from '@/components/ui'
import { ScanBar } from '@/components/scan-bar'
import { workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

const DAY = 86_400_000
const OPEN_BID_STATUSES = new Set(['draft', 'preparing', 'in_review', 'pending_approval', 'approved'])
const MANAGED_ACTIVE = new Set(['requested', 'quoted', 'accepted', 'in_progress'])

export default function DashboardPage() {
  const { configured, auth, can, loading: authLoading, isPro } = useAuth()
  const { tenders, fetchedAt, scan, loading, startScan } = useTenders(true)
  const [listings, setListings] = useState<DirectTender[]>([])
  const [sectors, setSectors] = useState<string[]>([])
  const [prefs, setPrefs] = useState<TenderPreferences | null>(null)
  const [fx, setFx] = useState<FxRate | null>(null)
  const [awards, setAwards] = useState<AwardNotice[]>([])
  const [bids, setBids] = useState<WorkspaceBid[] | null>(null)
  const [docs, setDocs] = useState<VaultDocument[] | null>(null)
  const [managed, setManaged] = useState<ManagedRequest[] | null>(null)
  const [genDocs, setGenDocs] = useState<GeneratedDoc[] | null>(null)

  const officer = can('procure.manage')
  const canPublish = can('tenders.list') && Boolean(auth.activeOrgId)
  const platformAdmin = can('admin.users') || can('admin.orgs') || can('admin.sync')
  const signedIn = configured && Boolean(auth.user)

  useEffect(() => {
    if (!signedIn || (!officer && !can('tenders.list'))) return
    workspaceRequest<DirectTender[]>('/api/tenders/direct').then(setListings).catch(() => {})
  }, [signedIn, officer, can])

  useEffect(() => {
    if (!signedIn || !auth.activeOrgId) { setSectors([]); return }
    workspaceRequest<OrgWorkspace>('/api/org')
      .then((data) => setSectors(data.activeOrg?.business_sectors ?? []))
      .catch(() => setSectors([]))
  }, [signedIn, auth.activeOrgId])

  useEffect(() => {
    if (!signedIn || !isPro) { setPrefs(null); return }
    workspaceRequest<TenderPreferences>('/api/preferences').then(setPrefs).catch(() => setPrefs(null))
  }, [signedIn, isPro])

  // workspace activity + FX — best effort, hidden when unavailable (local mode)
  useEffect(() => {
    workspaceRequest<FxRate>('/api/fx').then(setFx).catch(() => setFx(null))
    workspaceRequest<{ awards: AwardNotice[] }>('/api/awards').then((d) => setAwards(d.awards ?? [])).catch(() => setAwards([]))
  }, [])
  useEffect(() => {
    if (!signedIn) { setBids(null); setDocs(null); setManaged(null); setGenDocs(null); return }
    workspaceRequest<WorkspaceBid[]>('/api/bids').then(setBids).catch(() => setBids([]))
    workspaceRequest<VaultDocument[]>('/api/documents').then(setDocs).catch(() => setDocs([]))
    workspaceRequest<ManagedRequest[]>('/api/managed-requests').then(setManaged).catch(() => setManaged([]))
    if (isPro) workspaceRequest<GeneratedDoc[]>('/api/generated-docs').then(setGenDocs).catch(() => setGenDocs([]))
    else setGenDocs([])
  }, [signedIn, isPro])

  if (configured && authLoading) {
    return <div className="p-10 flex justify-center"><Spinner label="Loading your workspace…" /></div>
  }

  const now = Date.now()
  const open = tenders.filter((t) => t.closingTs === null || t.closingTs > now)
  const priority = tenders.filter((t) => t.isPriority)
  const closingSoon = open.filter((t) => t.closingTs && t.closingTs - now < 14 * DAY)
  const entities = new Set(tenders.map((t) => t.procuringEntity)).size
  const privateCount = tenders.filter((t) => t.source === 'direct').length

  // weekly closing histogram — open tenders grouped by week for the next 4 weeks
  const weeks = [0, 1, 2, 3].map((w) => ({
    label: w === 0 ? 'This week' : `Week ${w + 1}`,
    count: open.filter((t) => t.closingTs && t.closingTs - now >= w * 7 * DAY && t.closingTs - now < (w + 1) * 7 * DAY).length,
  }))
  const weekMax = Math.max(1, ...weeks.map((w) => w.count))

  const soonestPriority = [...priority.filter((t) => t.closingTs === null || t.closingTs > now)]
    .sort((a, b) => (a.closingTs ?? Infinity) - (b.closingTs ?? Infinity))
    .slice(0, 8)

  const pendingReview = listings.filter((l) => l.status === 'pending').length
  const personalised = isPro && prefs && (prefs.categories.length > 0 || prefs.types.length > 0 || prefs.keywords.length > 0)
  const recommendations = recommendTenders(
    open,
    personalised ? prefs : { ...EMPTY_PREFERENCES, categories: sectors.length ? sectors : PRIORITY_CATEGORIES.map((c) => c.id) },
  )

  const soon = DATE_STAMP(now + 30 * DAY)
  const today = DATE_STAMP(now)
  const expiringDocs = (docs ?? []).filter((d) => d.expires_on && d.expires_on <= soon)
  const activeBids = (bids ?? []).filter((b) => OPEN_BID_STATUSES.has(b.status))
  const activeManaged = (managed ?? []).filter((r) => MANAGED_ACTIVE.has(r.status))

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="text-sm text-slate-500">Your tender pipeline and workspace activity at a glance</p>
      </div>

      {/* Role-specific shortcuts */}
      {(officer || canPublish || platformAdmin) && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {officer && (
            <Link href="/procure">
              <Card className="p-4 h-full flex items-center gap-4 hover:border-brand-500 hover:shadow transition-all cursor-pointer">
                <div className="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center shrink-0">
                  <Gavel className="w-5 h-5 text-amber-600" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800">Procurement Review</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {pendingReview ? `${pendingReview} listing${pendingReview === 1 ? '' : 's'} awaiting review` : 'Review private tender listings'}
                  </div>
                </div>
              </Card>
            </Link>
          )}
          {canPublish && (
            <Link href="/tenders/new">
              <Card className="p-4 h-full flex items-center gap-4 hover:border-brand-500 hover:shadow transition-all cursor-pointer">
                <div className="w-10 h-10 rounded-lg bg-sky-50 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5 text-sky-600" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800">Publish Tender</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {listings.length ? `${listings.length} listing${listings.length === 1 ? '' : 's'} posted by your organisation` : 'Post a private tender listing'}
                  </div>
                </div>
              </Card>
            </Link>
          )}
          {platformAdmin && (
            <Link href="/admin">
              <Card className="p-4 h-full flex items-center gap-4 hover:border-brand-500 hover:shadow transition-all cursor-pointer">
                <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                  <Shield className="w-5 h-5 text-slate-600" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800">Platform Admin</div>
                  <div className="text-xs text-slate-500 mt-0.5">Users, organisations, sync & audit</div>
                </div>
              </Card>
            </Link>
          )}
        </div>
      )}

      {/* Government entity support */}
      {auth.orgKind === 'government' && (
        <Card className="p-4 border-indigo-200 bg-indigo-50/60 flex items-start gap-3">
          <Landmark className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <span className="font-semibold text-indigo-900">Government partner workspace.</span>
            <span className="text-indigo-800"> Private listing fees are waived for your entity, and your account is
              flagged for dedicated public-sector support — our team will assist with publishing, compliance and
              supplier onboarding on request.</span>
          </div>
        </Card>
      )}

      <ScanBar scan={scan} fetchedAt={fetchedAt} onScan={startScan} />

      {/* Platform stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Live Tenders" value={loading ? '…' : tenders.length} sub={`${entities} procuring entities`} />
        <StatCard label="Priority Matches" value={loading ? '…' : priority.length} sub="In your sectors" accent />
        <StatCard label="Closing ≤ 14 days" value={loading ? '…' : closingSoon.length} sub="Act fast" />
        <StatCard
          label="USD / ZWG (RBZ)"
          value={fx?.usdZwg ? fx.usdZwg.toFixed(4) : '—'}
          sub={fx ? (fx.source === 'rbz' ? 'Interbank, auto' : fx.source === 'env' ? 'Manual rate' : 'Rate unavailable') : 'Loading…'}
        />
      </div>
      {fx?.note && (
        <p className="flex items-center gap-1.5 -mt-3 text-[11px] text-slate-400">
          <Banknote className="size-3" /> {fx.note}{' '}
          <a href="https://www.rbz.co.zw" target="_blank" rel="noreferrer" className="underline">rbz.co.zw</a>
        </p>
      )}

      {/* Workspace stats — only when Supabase-backed activity exists */}
      {signedIn && (bids || docs || managed || genDocs) && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Link href="/bids"><StatCard label="Active Bids" value={activeBids.length} sub="In your workspace" /></Link>
          <Link href="/documents"><StatCard label="Docs expiring ≤30d" value={expiringDocs.length} sub="Compliance vault" /></Link>
          <Link href="/bids"><StatCard label="Managed Requests" value={activeManaged.length} sub="Done-for-you bids" /></Link>
          {genDocs !== null && <Link href="/tools"><StatCard label="Saved Documents" value={genDocs.length} sub="BoQ · BoM · invoices · quotes" /></Link>}
        </div>
      )}

      {/* Charts row */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <TrendingUp className="w-4 h-4 text-brand-600" /> Tenders closing by week
          </h2>
          <div className="mt-4 flex h-36 items-end gap-4">
            {weeks.map((w) => (
              <div key={w.label} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-700">{w.count}</span>
                <div className="w-full rounded-t-md bg-brand-500/80 transition-all"
                  style={{ height: `${Math.max(4, Math.round((w.count / weekMax) * 100))}%` }} />
                <span className="text-[11px] text-slate-500">{w.label}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Open tenders with a confirmed closing date, next 28 days.</p>
        </Card>

        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <PieChart className="w-4 h-4 text-brand-600" /> Tender sources
          </h2>
          <div className="mt-4 flex h-4 overflow-hidden rounded-full bg-slate-100">
            <div className="bg-brand-600" style={{ width: `${tenders.length ? (100 * (tenders.length - privateCount)) / tenders.length : 0}%` }} />
            <div className="bg-sky-500" style={{ width: `${tenders.length ? (100 * privateCount) / tenders.length : 0}%` }} />
          </div>
          <div className="mt-3 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-brand-600" /> eGP Portal — {tenders.length - privateCount}</div>
            <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-sky-500" /> Private listings — {privateCount}</div>
          </div>
        </Card>
      </div>

      {/* Latest award notices — who won on eGP */}
      {awards.length > 0 && (
        <Card>
          <div className="px-4 py-3 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" /> Latest award notices on eGP
            </h2>
          </div>
          <div className="divide-y divide-slate-100">
            {awards.slice(0, 6).map((a) => (
              <div key={a.noticeId} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-800 truncate">{a.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                    Awarded to <span className="font-semibold text-emerald-700">{a.awardee}</span>
                    {a.awardDate && <span> · {a.awardDate}</span>}
                  </div>
                </div>
                <span className="flex items-center gap-3 shrink-0">
                  <Link href={`/tenders/${a.tenderId}`} className="text-xs font-medium text-brand-700 hover:underline">Tender</Link>
                  <a href={a.sourceUrl} target="_blank" rel="noreferrer" className="text-xs font-medium text-slate-500 hover:text-brand-700 hover:underline">Notice</a>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Workspace activity */}
      {signedIn && (bids || docs || managed) && (
        <Card>
          <div className="px-4 py-3 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
              <Activity className="w-4 h-4 text-brand-600" /> Your activity
            </h2>
          </div>
          <div className="grid sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
            <div className="p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
                <FolderKanban className="size-3.5" /> Active bids
              </div>
              <ul className="mt-2 space-y-1.5 text-sm">
                {(bids ?? []).filter((b) => OPEN_BID_STATUSES.has(b.status)).slice(0, 4).map((b) => (
                  <li key={b.id} className="truncate text-slate-700">
                    <Link href="/bids" className="hover:text-brand-700">{b.tender_title || b.tender_id}</Link>
                    <span className="ml-1.5 text-[10px] uppercase tracking-wide text-slate-400">{b.status.replace(/_/g, ' ')}</span>
                  </li>
                ))}
                {!(bids ?? []).some((b) => OPEN_BID_STATUSES.has(b.status)) && (
                  <li className="text-xs text-slate-400">No active bids — <Link href="/tenders" className="text-brand-700 underline">find a tender</Link></li>
                )}
              </ul>
            </div>
            <div className="p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
                <FileCheck2 className="size-3.5" /> Docs expiring ≤ 30d
              </div>
              <ul className="mt-2 space-y-1.5 text-sm">
                {expiringDocs.slice(0, 4).map((d) => (
                  <li key={d.id} className="truncate text-slate-700">
                    <Link href="/documents" className="hover:text-brand-700">{d.name}</Link>
                    <span className={cn('ml-1.5 text-[10px] font-semibold', d.expires_on && d.expires_on < today ? 'text-red-600' : 'text-amber-600')}>
                      {d.expires_on && d.expires_on < today ? 'expired' : d.expires_on}
                    </span>
                  </li>
                ))}
                {!expiringDocs.length && <li className="text-xs text-slate-400">Nothing expiring soon</li>}
              </ul>
            </div>
            <div className="p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
                <AlertTriangle className="size-3.5" /> Managed requests
              </div>
              <ul className="mt-2 space-y-1.5 text-sm">
                {activeManaged.slice(0, 4).map((r) => (
                  <li key={r.id} className="truncate text-slate-700">
                    <Link href="/bids" className="hover:text-brand-700">{r.tender_title || r.tender_id}</Link>
                    <span className="ml-1.5 text-[10px] uppercase tracking-wide text-slate-400">{r.status.replace(/_/g, ' ')}</span>
                  </li>
                ))}
                {!activeManaged.length && <li className="text-xs text-slate-400">No managed requests in flight</li>}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {/* Recommended for you */}
      {recommendations.length > 0 && (
        <Card>
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-brand-600" />
              Recommended for you{personalised ? ' — your preferences' : ''}
            </h2>
            <span className="flex items-center gap-3">
              {isPro && (
                <Link href="/preferences" className="text-xs font-medium text-brand-700 hover:underline">
                  {personalised ? 'Update preferences' : 'Set preferences'}
                </Link>
              )}
              <Link href="/tenders" className="text-xs font-medium text-brand-700 hover:underline flex items-center gap-1">
                Browse all <ArrowRight className="w-3 h-3" />
              </Link>
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {recommendations.map(({ tender: t }) => {
              const until = timeUntil(t.closingTs)
              return (
                <Link key={t.id} href={`/tenders/${t.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-800 truncate">{t.title}</div>
                    <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                      <Building2 className="w-3 h-3 shrink-0" />
                      <span className="truncate">{t.procuringEntity}</span>
                      {t.source === 'direct' && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">Private</span>
                      )}
                    </div>
                  </div>
                  <div className="hidden md:flex gap-1">
                    {t.priorityCategories.slice(0, 2).map((c) => <CategoryBadge key={c} id={c} small />)}
                  </div>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold whitespace-nowrap',
                      until.urgent ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600',
                    )}
                  >
                    <Clock className="w-3 h-3" />
                    {until.label}
                  </span>
                </Link>
              )
            })}
          </div>
        </Card>
      )}

      {/* Priority sectors */}
      <div>
        <h2 className="text-sm font-semibold text-slate-700 uppercase tracking-wide mb-4">Your Priority Sectors</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {PRIORITY_CATEGORIES.map((cat) => {
            const count = tenders.filter((t) => t.priorityCategories.includes(cat.id)).length
            const Icon = CATEGORY_ICONS[cat.id]
            return (
              <Link key={cat.id} href={`/tenders?cat=${cat.id}`} className="h-full">
                <Card className="p-4 h-full flex flex-col hover:border-brand-500 hover:shadow transition-all cursor-pointer">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    {Icon && <Icon className="w-6 h-6 text-brand-600 shrink-0" />}
                    <div className="text-2xl font-bold text-brand-700 leading-none">{count}</div>
                  </div>
                  <div className="text-sm font-semibold text-slate-800 leading-tight">{cat.label}</div>
                  <div className="text-xs text-slate-400 mt-2 leading-snug flex-1">{cat.blurb}</div>
                </Card>
              </Link>
            )
          })}
          <Link href="/tenders" className="h-full">
            <Card className="p-4 h-full flex flex-col justify-between hover:border-brand-500 hover:shadow transition-all cursor-pointer bg-slate-50/50">
              <div className="flex items-center justify-between gap-2 mb-2">
                <LayoutDashboard className="w-6 h-6 text-slate-400 shrink-0" />
                <div className="text-2xl font-bold text-slate-700 leading-none">{tenders.length}</div>
              </div>
              <div className="text-sm font-semibold text-slate-800 leading-tight">All Categories</div>
              <div className="text-xs text-slate-400 mt-2 leading-snug flex-1">Browse all live tender sectors</div>
            </Card>
          </Link>
        </div>
      </div>

      {/* Closing soonest */}
      <Card>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="font-semibold text-slate-800 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Priority tenders closing soonest
          </h2>
          <Link href="/tenders?priority=1" className="text-xs font-medium text-brand-700 hover:underline flex items-center gap-1">
            View all <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        <div className="divide-y divide-slate-100">
          {soonestPriority.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-slate-400">
              {loading ? 'Scanning eGP portal…' : 'No priority tenders found — run a scan.'}
            </div>
          )}
          {soonestPriority.map((t) => {
            const until = timeUntil(t.closingTs)
            return (
              <Link key={t.id} href={`/tenders/${t.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-slate-800 truncate">{t.title}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">{t.procuringEntity}</span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono">{t.controlNumber}</span>
                  </div>
                </div>
                <div className="hidden md:flex gap-1">
                  {t.priorityCategories.slice(0, 2).map((c) => <CategoryBadge key={c} id={c} small />)}
                </div>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold whitespace-nowrap',
                    until.urgent ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  <Clock className="w-3 h-3" />
                  {until.label}
                </span>
              </Link>
            )
          })}
        </div>
      </Card>
    </div>
  )
}

function DATE_STAMP(ms: number) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms)
}
