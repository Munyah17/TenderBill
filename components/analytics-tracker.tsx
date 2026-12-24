'use client'

import { Suspense, useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { initTracking, trackEvent, trackHeartbeat, trackSessionEnd } from '@/lib/track'

const HEARTBEAT_MS = 30_000

// Mounts once in the root layout. Initializes visitor/session ids, records
// page_view on every route change, heartbeats while visible so session
// duration is measured, and flushes a session_end on unload.
function TrackerInner() {
  const pathname = usePathname()
  const search = useSearchParams()

  useEffect(() => {
    initTracking()
    const onHide = () => trackSessionEnd()
    const onVisible = () => {
      if (document.visibilityState === 'visible') trackHeartbeat()
    }
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVisible)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') trackHeartbeat()
    }, HEARTBEAT_MS)
    return () => {
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVisible)
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    trackEvent('page_view', search.size ? { query: search.toString().slice(0, 300) } : {})
  }, [pathname, search])

  return null
}

export function AnalyticsTracker() {
  return (
    <Suspense fallback={null}>
      <TrackerInner />
    </Suspense>
  )
}
