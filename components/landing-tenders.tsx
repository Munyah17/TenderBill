'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ArrowRight, Building2, Clock, Lock, Radar } from 'lucide-react'
import type { ScanState, TenderSummary } from '@/lib/types'
import { timeUntil } from '@/lib/format'
import { CategoryBadge } from '@/components/ui'
import { isSupabaseConfigured } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

interface TendersResponse {
  tenders: TenderSummary[]
  fetchedAt: number | null
  listTtl: number
  scan: ScanState
}

const PREVIEW_COUNT = 8

export function LandingTenders() {
  const [tenders, setTenders] = useState<TenderSummary[]>([])
  const [status, setStatus] = useState<'loading' | 'scanning' | 'ready' | 'empty' | 'error'>('loading')
  const [reload, setReload] = useState(0)
  const configured = isSupabaseConfigured()

  useEffect(() => {
    let cancelled = false
    let tries = 0

    const load = async () => {
      try {
        const res = await fetch('/api/tenders', { cache: 'no-store' })
        if (!res.ok) throw new Error('Tender feed failed')
        const data: TendersResponse = await res.json()
        if (cancelled) return
        setTenders(data.tenders)
        if (data.scan?.status === 'scanning') {
          setStatus('scanning')
          if (tries++ < 40) setTimeout(load, 3000)
          else setStatus(data.tenders.length ? 'ready' : 'error')
          return
        }
        if (data.tenders.length) setStatus('ready')
        else setStatus(data.scan?.status === 'error' ? 'error' : 'empty')
      } catch {
        if (!cancelled) setStatus('error')
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [reload])

  if (status === 'loading' || status === 'scanning') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
        <Radar className="w-6 h-6 text-brand-600 mx-auto mb-3 animate-pulse" />
        <p className="text-sm font-medium text-slate-600">
          {status === 'scanning' ? 'Scanning egp.praz.org.zw for live tenders…' : 'Loading live tenders…'}
        </p>
        <p className="text-xs text-slate-400 mt-1">First scan takes ~30 seconds</p>
      </div>
    )
  }

  if (status === 'error') {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-10 text-center text-sm text-amber-900">
        <p>Couldn&apos;t reach the eGP tender index just now. This is temporary — the app keeps every tender it finds and retries.</p>
        <button
          type="button"
          onClick={() => { setStatus('loading'); setReload((n) => n + 1) }}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700"
        >
          Retry tender scan
        </button>
      </div>
    )
  }

  if (status === 'empty') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
        No live tenders to show right now — check back soon.
      </div>
    )
  }

  const now = Date.now()
  const open = tenders
    .filter((t) => t.closingTs === null || t.closingTs > now)
    .sort((a, b) => (a.closingTs ?? Infinity) - (b.closingTs ?? Infinity))
  const preview = open.slice(0, PREVIEW_COUNT)

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="divide-y divide-slate-100">
        {preview.map((t) => {
          const until = timeUntil(t.closingTs)
          const href = configured ? `/login?next=/tenders/${t.id}` : `/tenders/${t.id}`
          return (
            <Link key={t.id} href={href} className="flex items-center gap-4 px-4 sm:px-5 py-3.5 hover:bg-slate-50 transition-colors">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-800 truncate">{t.title}</div>
                <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5 min-w-0">
                  <Building2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{t.procuringEntity}</span>
                  {t.source === 'direct' && (
                    <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-semibold">Direct</span>
                  )}
                </div>
              </div>
              <div className="hidden md:flex gap-1 shrink-0">
                {t.priorityCategories.slice(0, 2).map((c) => <CategoryBadge key={c} id={c} small />)}
              </div>
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0',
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
      <div className="border-t border-slate-100 bg-slate-50 px-5 py-3 flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs text-slate-500 flex items-center gap-1.5">
          {configured ? (
            <>
              <Lock className="w-3 h-3" />
              Sign in to view full details and prepare a bid
            </>
          ) : (
            <>Showing {preview.length} of {open.length} open tenders</>
          )}
        </p>
        <Link href={configured ? '/register' : '/tenders'}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-700 hover:underline">
          {configured ? `Create free account to browse all ${open.length}` : `Browse all ${open.length} tenders`} <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  )
}
