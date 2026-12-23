'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ScanState, TenderSummary } from './types'

interface TendersResponse {
  tenders: TenderSummary[]
  fetchedAt: number | null
  listTtl: number
  scan: ScanState
}

export function useTenders(autoScan = true) {
  const [tenders, setTenders] = useState<TenderSummary[]>([])
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [scan, setScan] = useState<ScanState | null>(null)
  const [loading, setLoading] = useState(true)
  const stateRef = useRef({ fetchedAt: null as number | null, scanning: false })

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/tenders', { cache: 'no-store' })
      const data: TendersResponse = await res.json()
      setTenders(data.tenders)
      setFetchedAt(data.fetchedAt)
      setScan(data.scan)
      stateRef.current = { fetchedAt: data.fetchedAt, scanning: data.scan?.status === 'scanning' }
      return data
    } finally {
      setLoading(false)
    }
  }, [])

  const requestScan = useCallback(async (force: boolean) => {
    const response = await fetch('/api/tenders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: force }),
    })
    if (response.ok) await refresh()
  }, [refresh])
  const startScan = useCallback(() => requestScan(true), [requestScan])

  // Poll progress with the lightweight ?meta=1 endpoint — fast ticks only
  // while a scan is actually running, lazy checks otherwise. The full
  // ~600-row feed is fetched once and again only when the data changes.
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const FAST_MS = 2000
    const SLOW_MS = 30_000

    const maybeScan = async (d: { fetchedAt: number | null; listTtl: number; scan: ScanState | null }) => {
      if (cancelled || !autoScan || !d.scan) return
      const stale = !d.fetchedAt || Date.now() - d.fetchedAt > (d.listTtl ?? 0)
      const recentError =
        d.scan.status === 'error' &&
        d.scan.finishedAt &&
        Date.now() - new Date(d.scan.finishedAt).getTime() < 60_000
      if (d.scan.status !== 'scanning' && !recentError && (d.scan.status === 'idle' || stale)) {
        await requestScan(false)
      }
    }

    const schedule = (ms: number) => {
      if (!cancelled) timer = setTimeout(tick, ms)
    }

    const tick = async () => {
      try {
        const res = await fetch('/api/tenders?meta=1', { cache: 'no-store' })
        const meta: TendersResponse | null = res.ok ? await res.json() : null
        if (cancelled || !meta) return schedule(SLOW_MS)
        const scanning = meta.scan?.status === 'scanning'
        const newer = (meta.fetchedAt ?? 0) > (stateRef.current.fetchedAt ?? 0)
        if (newer || (!scanning && stateRef.current.scanning)) {
          const d = await refresh()
          if (cancelled || !d) return schedule(SLOW_MS)
          await maybeScan(d)
        } else {
          setScan(meta.scan)
          stateRef.current.scanning = scanning
          await maybeScan({ fetchedAt: meta.fetchedAt, listTtl: meta.listTtl, scan: meta.scan })
        }
        schedule(scanning ? FAST_MS : SLOW_MS)
      } catch {
        schedule(SLOW_MS)
      }
    }

    void refresh().then(async (d) => {
      if (d) await maybeScan(d)
      schedule(SLOW_MS)
    })
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [autoScan, refresh, requestScan])

  return { tenders, fetchedAt, scan, loading, startScan, refresh }
}

// ---- localStorage: company profile + saved bids ----

export interface CompanyProfile {
  name: string
  regNumber: string
  taxNumber: string
  prazCategory: string
  address: string
  city: string
  phone: string
  email: string
  contactPerson: string
  signatory: string
  signatoryTitle: string
  bankName: string
  bankAccount: string
  vatRegistered: boolean
  experience: string
}

export const EMPTY_PROFILE: CompanyProfile = {
  name: '', regNumber: '', taxNumber: '', prazCategory: '', address: '', city: '',
  phone: '', email: '', contactPerson: '', signatory: '', signatoryTitle: '',
  bankName: '', bankAccount: '', vatRegistered: false, experience: '',
}

export function loadProfile(): CompanyProfile {
  if (typeof window === 'undefined') return EMPTY_PROFILE
  try {
    return { ...EMPTY_PROFILE, ...JSON.parse(localStorage.getItem('tb_profile') ?? '{}') }
  } catch {
    return EMPTY_PROFILE
  }
}

export function saveProfile(p: CompanyProfile) {
  localStorage.setItem('tb_profile', JSON.stringify(p))
}

export interface SavedBid {
  tenderId: string
  title: string
  entity: string
  closingDate: string
  savedAt: string
  status: 'preparing' | 'ready' | 'submitted'
}

export function loadBids(): SavedBid[] {
  if (typeof window === 'undefined') return []
  try {
    return JSON.parse(localStorage.getItem('tb_bids') ?? '[]')
  } catch {
    return []
  }
}

export function saveBid(bid: SavedBid) {
  const bids = loadBids().filter((b) => b.tenderId !== bid.tenderId)
  bids.unshift(bid)
  localStorage.setItem('tb_bids', JSON.stringify(bids))
}

export function removeBid(tenderId: string) {
  localStorage.setItem('tb_bids', JSON.stringify(loadBids().filter((b) => b.tenderId !== tenderId)))
}
