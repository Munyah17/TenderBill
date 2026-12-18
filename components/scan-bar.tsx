'use client'

import { RefreshCw, Wifi, WifiOff } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import type { ScanState } from '@/lib/types'
import { cn } from '@/lib/utils'

export function ScanBar({
  scan, fetchedAt, onScan,
}: {
  scan: ScanState | null
  fetchedAt: number | null
  onScan: () => void
}) {
  const { configured, can } = useAuth()
  const scanning = scan?.status === 'scanning'
  const pct = scan?.pagesTotal ? Math.round((scan.pagesDone / scan.pagesTotal) * 100) : 0
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          {scan?.status === 'error' ? (
            <WifiOff className="w-5 h-5 text-red-500" />
          ) : (
            <Wifi className={cn('w-5 h-5', scanning ? 'text-brand-600 animate-pulse' : 'text-slate-400')} />
          )}
          <div>
            <div className="text-sm font-semibold text-slate-800">
              {scanning
                ? `Scanning eGP portal — page ${scan?.pagesDone ?? 0}/${scan?.pagesTotal ?? '…'} · ${scan?.tendersFound ?? 0} tenders found`
                : scan?.status === 'done'
                  ? `Last scan found ${scan.tendersFound} live tenders`
                  : scan?.status === 'error'
                    ? `Scan failed: ${scan.error}`
                    : 'Ready to scan the eGP portal'}
            </div>
            <div className="text-xs text-slate-500">
              {fetchedAt
                ? `Data refreshed ${new Date(fetchedAt).toLocaleTimeString()} · ${new Date(fetchedAt).toLocaleDateString()} · Auto-syncs every 48 hours`
                : 'Live tenders index at egp.praz.org.zw'}
            </div>
          </div>
        </div>
        {(!configured || can('admin.sync') || can('tenderdata.manage')) && <button
          onClick={onScan}
          disabled={scanning}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <RefreshCw className={cn('w-4 h-4', scanning && 'animate-spin')} />
          {scanning ? 'Scanning…' : 'Scan eGP Now'}
        </button>}
      </div>
      {(scanning || (scan?.status === 'done' && scan.pagesTotal > 1)) && (
        <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-brand-500 rounded-full transition-all duration-500"
            style={{ width: `${scanning ? pct : 100}%` }}
          />
        </div>
      )}
    </div>
  )
}
