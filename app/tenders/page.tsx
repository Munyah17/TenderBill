'use client'

import Link from 'next/link'
import { Suspense, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { ArrowUpDown, Building2, ChevronLeft, ChevronRight, Clock, Search, SlidersHorizontal } from 'lucide-react'
import { OTHER_LABELS, PRIORITY_CATEGORIES } from '@/lib/categories'
import { useTenders } from '@/lib/client'
import { timeUntil } from '@/lib/format'
import { CATEGORY_ICONS, Card, CategoryBadge, Spinner } from '@/components/ui'
import { ScanBar } from '@/components/scan-bar'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 40

type SortKey = 'closing' | 'published' | 'entity' | 'title'


function TendersBrowser() {
  const params = useSearchParams()
  const { tenders, fetchedAt, scan, loading, startScan } = useTenders(true)

  const [q, setQ] = useState(params.get('q') ?? '')
  const [cat, setCat] = useState(params.get('cat') ?? '')
  const [entity, setEntity] = useState('')
  const [priorityOnly, setPriorityOnly] = useState(params.get('priority') === '1')
  const [openOnly, setOpenOnly] = useState(true)
  const [sort, setSort] = useState<SortKey>('closing')
  const [page, setPage] = useState(0)

  const entities = useMemo(
    () => [...new Set(tenders.map((t) => t.procuringEntity).filter(Boolean))].sort(),
    [tenders],
  )

  const filtered = useMemo(() => {
    let list = tenders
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
  }, [tenders, q, cat, entity, priorityOnly, openOnly, sort])

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pageCount - 1)
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)

  return (
    <div className="p-6 space-y-5 max-w-7xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">All Tenders</h1>
        <p className="text-sm text-slate-500">Every live tender on the eGP portal — {filtered.length} shown</p>
      </div>

      <ScanBar scan={scan} fetchedAt={fetchedAt} onScan={startScan} />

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
            <SlidersHorizontal className="w-3 h-3" /> {filtered.length} of {tenders.length}
          </span>
        </div>
      </Card>

      {loading && tenders.length === 0 ? (
        <Card className="p-10 flex justify-center"><Spinner label="Scanning the eGP portal…" /></Card>
      ) : (
        <Card>
          <div className="overflow-x-auto">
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
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">{t.id}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{t.controlNumber}</td>
                      <td className="px-4 py-3">
                        <Link href={`/tenders/${t.id}`} className="font-medium text-slate-800 hover:text-brand-700 line-clamp-2">
                          {t.title}
                        </Link>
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
                <button onClick={() => setPage(safePage - 1)} disabled={safePage === 0}
                  className="p-1.5 rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
                <button onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1}
                  className="p-1.5 rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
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
