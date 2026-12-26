'use client'

import Link from 'next/link'
import { Suspense, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpDown, Banknote, Building2, ChevronLeft, ChevronRight, Clock, Globe, Megaphone, Search, SlidersHorizontal, Trophy } from 'lucide-react'
import { OTHER_LABELS, PRIORITY_CATEGORIES } from '@/lib/categories'
import { useAuth } from '@/components/auth-provider'
import { useTenders } from '@/lib/client'
import { directSummary, type DirectTender } from '@/lib/direct'
import { timeUntil } from '@/lib/format'
import { workspaceRequest } from '@/lib/workspace-client'
import { trackEvent } from '@/lib/track'
import { CATEGORY_ICONS, Card, CategoryBadge, Spinner } from '@/components/ui'
import { ScanBar } from '@/components/scan-bar'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 40

type SortKey = 'closing' | 'published' | 'entity' | 'title'
type SourceTab = 'all' | 'egp' | 'direct'

const SOURCE_TABS: { id: SourceTab; label: string; badge: string }[] = [
  { id: 'all', label: 'All', badge: 'bg-slate-100 text-slate-600' },
  { id: 'egp', label: 'eGP Portal (official)', badge: 'bg-brand-100 text-brand-800' },
  { id: 'direct', label: 'Private Listings', badge: 'bg-sky-100 text-sky-800' },
]

const SOURCE_HINTS: Record<SourceTab, string> = {
  all: 'Official tenders scraped from egp.praz.org.zw plus private listings posted by buyers on Tenderpreneur.',
  egp: 'Official tenders from the national eGP portal — apply through egp.praz.org.zw.',
  direct: 'Private tenders posted directly on Tenderpreneur by buyers — apply via the contact on the listing, not eGP.',
}

export function SourceBadge({ source }: { source?: 'egp' | 'direct' }) {
  return source === 'direct'
    ? <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold whitespace-nowrap">Private</span>
    : <span className="px-1.5 py-0.5 rounded bg-brand-100 text-brand-800 text-[10px] font-semibold whitespace-nowrap">eGP</span>
}

function TendersBrowser() {
  const params = useSearchParams()
  const { tenders, fetchedAt, scan, loading, startScan } = useTenders(true)
  const { isPro } = useAuth()
  const mine = params.get('mine') === '1'
  const [mineRows, setMineRows] = useState<DirectTender[]>([])

  const [q, setQ] = useState(params.get('q') ?? '')
  const [source, setSource] = useState<SourceTab>(
    params.get('tab') === 'direct' || params.get('tab') === 'egp' ? (params.get('tab') as SourceTab) : 'all',
  )
  const [cat, setCat] = useState(params.get('cat') ?? '')
  const [entity, setEntity] = useState('')
  const [priorityOnly, setPriorityOnly] = useState(params.get('priority') === '1')
  const [openOnly, setOpenOnly] = useState(true)
  const [sort, setSort] = useState<SortKey>('closing')
  const [page, setPage] = useState(0)

  // Analytics: record search usage (debounced) — feeds the marketing console.
  useEffect(() => {
    const t = q.trim()
    if (t.length < 2) return
    const timer = setTimeout(() => trackEvent('search', { q: t.slice(0, 120) }), 800)
    return () => clearTimeout(timer)
  }, [q])

  // ?mine=1 (vendor view): also pull the org's own listings, including ones
  // still pending review that aren't in the public feed yet.
  useEffect(() => {
    if (!mine) return
    workspaceRequest<DirectTender[]>('/api/tenders/direct').then(setMineRows).catch(() => {})
  }, [mine])

  const allTenders = useMemo(() => {
    if (!mine || !mineRows.length) return tenders
    const seen = new Set(tenders.map((t) => t.id))
    const extra = mineRows.map(directSummary).filter((t) => !seen.has(t.id))
    return [...tenders, ...extra]
  }, [tenders, mine, mineRows])

  const entities = useMemo(
    () => [...new Set(allTenders.map((t) => t.procuringEntity).filter(Boolean))].sort(),
    [allTenders],
  )

  const filtered = useMemo(() => {
    let list = allTenders
    if (source !== 'all') list = list.filter((t) => (t.source ?? 'egp') === source)
    if (openOnly) list = list.filter((t) => t.closingTs === null || t.closingTs > Date.now())
    if (priorityOnly) list = list.filter((t) => t.isPriority)
    if (cat) list = list.filter((t) => t.priorityCategories.includes(cat))
    if (entity) list = list.filter((t) => t.procuringEntity === entity)
    if (q.trim()) {
      const needle = q.trim().toLowerCase()
      list = list.filter((t) =>
        [t.title, t.controlNumber, t.procuringEntity, t.id, ...t.categoryNames]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      )
    }
    const sorted = [...list]
    switch (sort) {
      case 'closing':
        sorted.sort((a, b) => (a.closingTs ?? Infinity) - (b.closingTs ?? Infinity)); break
      case 'published':
        sorted.sort((a, b) => (b.closingTs ?? 0) - (a.closingTs ?? 0)); break
      case 'entity':
        sorted.sort((a, b) => a.procuringEntity.localeCompare(b.procuringEntity)); break
      case 'title':
        sorted.sort((a, b) => a.title.localeCompare(b.title)); break
    }
    return sorted
  }, [allTenders, source, q, cat, entity, priorityOnly, openOnly, sort])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  return (
    <div className="workspace-container space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Live Tenders</h1>
        <p className="text-sm text-slate-500">{SOURCE_HINTS[source]} {filtered.length} shown</p>
      </div>

      <ScanBar scan={scan} fetchedAt={fetchedAt} onScan={startScan} />

      <div className="flex flex-wrap items-center gap-2">
        {SOURCE_TABS.map((tab) => {
          const count = tab.id === 'all'
            ? allTenders.length
            : allTenders.filter((t) => (t.source ?? 'egp') === tab.id).length
          return (
            <button key={tab.id} type="button" onClick={() => { setSource(tab.id); setPage(0) }}
              aria-pressed={source === tab.id}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors',
                source === tab.id ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              )}>
              {tab.id === 'egp' && <Globe className="w-3.5 h-3.5" />}
              {tab.id === 'direct' && <Megaphone className="w-3.5 h-3.5" />}
              {tab.label}
              <span className={cn('px-1.5 py-0.5 rounded-full text-[10px]', tab.badge)}>{count}</span>
            </button>
          )
        })}
        {mine && <span className="text-xs text-slate-400">Showing your organisation&apos;s listings too</span>}
      </div>

      {source === 'direct' && !isPro && (
        <Card className="p-5 border-sky-200 bg-sky-50/60">
          <div className="flex items-start gap-3">
            <Megaphone className="w-5 h-5 text-sky-700 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-slate-900">Posting organisations are hidden on the free plan</p>
              <p className="text-sm text-slate-600 mt-0.5">
                You can browse private listings, but the buyer&apos;s identity, contacts and submission details show on Pro, Platinum and Enterprise plans.{' '}
                <Link href="/upgrade" className="text-brand-700 font-medium hover:underline">Upgrade to reveal them</Link>.
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-60">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(0) }}
              placeholder="Search title, reference, entity, keyword…"
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            />
          </div>
          <select
            value={cat}
            onChange={(e) => { setCat(e.target.value); setPage(0) }}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
          >
            <option value="">All categories</option>
            <optgroup label="Priority sectors">
              {PRIORITY_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </optgroup>
            <optgroup label="Other">
              {Object.entries(OTHER_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </optgroup>
          </select>
          <select
            value={entity}
            onChange={(e) => { setEntity(e.target.value); setPage(0) }}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white max-w-56"
          >
            <option value="">All entities</option>
            {entities.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white"
          >
            <option value="closing">Closing soonest</option>
            <option value="title">Title A–Z</option>
            <option value="entity">Entity A–Z</option>
          </select>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={priorityOnly} onChange={(e) => { setPriorityOnly(e.target.checked); setPage(0) }} className="accent-brand-600 w-4 h-4" />
            <span className="text-slate-700 font-medium">Priority sectors only</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={openOnly} onChange={(e) => { setOpenOnly(e.target.checked); setPage(0) }} className="accent-brand-600 w-4 h-4" />
            <span className="text-slate-700 font-medium">Hide closed</span>
          </label>
          <span className="ml-auto text-xs text-slate-400 flex items-center gap-1">
            <SlidersHorizontal className="w-3 h-3" /> {filtered.length} of {allTenders.length}
          </span>
        </div>
      </Card>

      {loading && tenders.length === 0 ? (
        <Card className="p-10 flex justify-center"><Spinner label="Scanning the eGP portal…" /></Card>
      ) : (
        <Card>
          {/* Mobile: stacked cards — the 6-column table doesn't fit phones */}
          <div className="divide-y divide-slate-100 md:hidden">
            {visible.map((t) => {
              const until = timeUntil(t.closingTs)
              return (
                <Link key={t.id} href={`/tenders/${t.id}`} className="block px-4 py-3.5 hover:bg-slate-50 active:bg-slate-100">
                  <div className="flex items-center gap-2 flex-wrap">
                    <SourceBadge source={t.source} />
                    <span className="font-mono text-[10px] text-slate-400">{t.controlNumber}</span>
                    <span className={cn('ml-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap',
                      until.closed ? 'bg-slate-100 text-slate-400' : until.urgent ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700')}>
                      <Clock className="w-3 h-3" />{until.label}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-medium text-slate-800 line-clamp-2">{t.title}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <Building2 className="w-3 h-3 shrink-0 text-slate-400" />
                    <span className="truncate">{t.procuringEntity}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {t.priorityCategories.slice(0, 3).map((c) => <CategoryBadge key={c} id={c} small />)}
                    {t.priorityCategories.length > 3 && (
                      <span className="text-[10px] text-slate-400">+{t.priorityCategories.length - 3}</span>
                    )}
                    {t.approvedBudget && (
                      <span className="ml-auto inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <Banknote className="w-3 h-3" />{t.approvedBudget}
                      </span>
                    )}
                    {t.award && (
                      <span className="ml-auto inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">
                        <Trophy className="w-3 h-3" />Awarded
                      </span>
                    )}
                  </div>
                </Link>
              )
            })}
            {visible.length === 0 && (
              <p className="px-4 py-10 text-center text-slate-400">No tenders match your filters.</p>
            )}
          </div>
          <div className="overflow-x-auto hidden md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Reference</th>
                  <th className="px-4 py-3 font-medium min-w-64">Tender</th>
                  <th className="px-4 py-3 font-medium">Categories</th>
                  <th className="px-4 py-3 font-medium">Entity</th>
                  <th className="px-4 py-3 font-medium"><span className="inline-flex items-center gap-1"><ArrowUpDown className="w-3 h-3" />Closing</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((t) => {
                  const until = timeUntil(t.closingTs)
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        <div className="flex flex-col items-start gap-1">
                          <SourceBadge source={t.source} />
                          {t.id}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{t.controlNumber}</td>
                      <td className="px-4 py-3">
                        <Link href={`/tenders/${t.id}`} className="font-medium text-slate-800 hover:text-brand-700 line-clamp-2">
                          {t.title}
                        </Link>
                        {t.approvedBudget && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <Banknote className="w-3 h-3" />{t.approvedBudget}
                          </span>
                        )}
                        {t.award && (
                          <span className="mt-1 ml-1 inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700" title={`Awarded to ${t.award.awardee}${t.award.awardDate ? ` on ${t.award.awardDate}` : ''}`}>
                            <Trophy className="w-3 h-3" />Awarded{t.award.awardee ? `: ${t.award.awardee}` : ''}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {t.priorityCategories.slice(0, 2).map((c) => <CategoryBadge key={c} id={c} small />)}
                          {t.priorityCategories.length > 2 && (
                            <span className="text-[10px] text-slate-400">+{t.priorityCategories.length - 2}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 max-w-44">
                        <span className="inline-flex items-center gap-1"><Building2 className="w-3 h-3 shrink-0 text-slate-400" /><span className="line-clamp-2">{t.procuringEntity}</span></span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="text-xs text-slate-600">{t.closingDate}</div>
                        <span className={cn('inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded text-[10px] font-semibold',
                          until.closed ? 'bg-slate-100 text-slate-400' : until.urgent ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700')}>
                          <Clock className="w-3 h-3" />{until.label}
                        </span>
                      </td>
                    </tr>
                  )
                })}
                {visible.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-400">No tenders match your filters.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {pageCount > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-sm">
              <span className="text-slate-500">Page {safePage + 1} of {pageCount}</span>
              <div className="flex gap-2">
                <button onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="Previous page"
                  className="h-9 w-9 grid place-items-center rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
                <button onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1} aria-label="Next page"
                  className="h-9 w-9 grid place-items-center rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
              </div>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}

export default function TendersPage() {
  return (
    <Suspense>
      <TendersBrowser />
    </Suspense>
  )
}
