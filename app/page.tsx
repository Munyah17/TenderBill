'use client'

import Link from 'next/link'
import { AlertTriangle, ArrowRight, Building2, Clock, LayoutDashboard } from 'lucide-react'
import { PRIORITY_CATEGORIES } from '@/lib/categories'
import { useTenders } from '@/lib/client'
import { timeUntil } from '@/lib/format'
import { CATEGORY_ICONS, Card, CategoryBadge, StatCard } from '@/components/ui'
import { ScanBar } from '@/components/scan-bar'
import { cn } from '@/lib/utils'

export default function Dashboard() {
  const { tenders, fetchedAt, scan, loading, startScan } = useTenders(true)

  const open = tenders.filter((t) => t.closingTs === null || t.closingTs > Date.now())
  const priority = tenders.filter((t) => t.isPriority)
  const closingSoon = open.filter((t) => t.closingTs && t.closingTs - Date.now() < 14 * 86_400_000)
  const entities = new Set(tenders.map((t) => t.procuringEntity)).size

  const soonestPriority = [...priority.filter((t) => t.closingTs === null || t.closingTs > Date.now())]
    .sort((a, b) => (a.closingTs ?? Infinity) - (b.closingTs ?? Infinity))
    .slice(0, 8)

  return (
    <div className="p-6 space-y-6 max-w-7xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500">Live tender opportunities from Zimbabwe&apos;s eGP portal</p>
        </div>
      </div>

      <ScanBar scan={scan} fetchedAt={fetchedAt} onScan={startScan} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Live Tenders" value={loading ? '…' : tenders.length} sub={`${entities} procuring entities`} />
        <StatCard label="Priority Matches" value={loading ? '…' : priority.length} sub="In your sectors" accent />
        <StatCard
          label="Closing ≤ 14 days"
          value={loading ? '…' : closingSoon.length}
          sub="Act fast"
        />
        <StatCard label="Open / Active" value={loading ? '…' : open.length} sub="Still accepting bids" />
      </div>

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
