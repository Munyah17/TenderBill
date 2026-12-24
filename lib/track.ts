'use client'

// Client-side analytics emitter. Sends small JSON payloads to /api/track via
// sendBeacon (falls back to keepalive fetch). No DB access, no secrets —
// server validates ids, event types and meta size.

const VISITOR_KEY = 'tb_vid'
const SESSION_KEY = 'tb_sid'
const LAST_ACTIVE_KEY = 'tb_last_active'
const ATTR_KEY = 'tb_attr'
const SESSION_GAP_MS = 30 * 60 * 1000

export interface SessionAttr {
  landing: string
  referrer: string
  utm: Record<string, string>
}

let visitorId = ''
let sessionId = ''
let isNewVisitor = false

function uuid() {
  return crypto.randomUUID()
}

function readAttr(): SessionAttr {
  try {
    const raw = sessionStorage.getItem(ATTR_KEY)
    if (raw) return JSON.parse(raw) as SessionAttr
  } catch { /* fall through */ }
  const utm: Record<string, string> = {}
  try {
    const q = new URLSearchParams(location.search)
    for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content']) {
      const v = q.get(k)
      if (v) utm[k.replace(/^utm_/, '')] = v.slice(0, 120)
    }
  } catch { /* ignore */ }
  const attr: SessionAttr = {
    landing: location.pathname.slice(0, 300),
    referrer: (document.referrer || '').slice(0, 500),
    utm,
  }
  try { sessionStorage.setItem(ATTR_KEY, JSON.stringify(attr)) } catch { /* ignore */ }
  return attr
}

function send(type: string, meta: Record<string, unknown> = {}, withAttr = false) {
  if (!visitorId || !sessionId) return
  const body: Record<string, unknown> = {
    v: visitorId,
    s: sessionId,
    type,
    path: location.pathname.slice(0, 300),
    title: document.title.slice(0, 200),
    meta,
  }
  if (withAttr) {
    const attr = readAttr()
    body.attr = { ...attr, isNew: isNewVisitor }
  }
  const payload = JSON.stringify(body)
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([payload], { type: 'application/json' }))) return
  } catch { /* fall back */ }
  void fetch('/api/track', { method: 'POST', body: payload, keepalive: true }).catch(() => {})
}

// Called once by <AnalyticsTracker>. Returns the mark function for the
// visibility heartbeat.
export function initTracking(): { beginSession: () => void } {
  let freshSession = false
  try {
    visitorId = localStorage.getItem(VISITOR_KEY) ?? ''
    if (!visitorId) {
      visitorId = uuid()
      localStorage.setItem(VISITOR_KEY, visitorId)
      isNewVisitor = true
    }

    const last = Number(localStorage.getItem(LAST_ACTIVE_KEY) ?? 0)
    const storedSid = sessionStorage.getItem(SESSION_KEY) ?? ''
    freshSession = !storedSid || Date.now() - last > SESSION_GAP_MS
    sessionId = freshSession ? uuid() : storedSid
    sessionStorage.setItem(SESSION_KEY, sessionId)
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()))
  } catch {
    // Storage unavailable (private mode) — in-memory ids still work per tab.
    if (!visitorId) visitorId = uuid()
    if (!sessionId) sessionId = uuid()
    isNewVisitor = true
    freshSession = true
  }

  const beginSession = () => {
    send('session_start', {}, true)
    try { localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now())) } catch { /* ignore */ }
  }
  if (freshSession) beginSession()
  return { beginSession }
}

export function trackEvent(type: string, meta: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return
  send(type, meta)
}

export function trackHeartbeat() {
  send('heartbeat')
  try { localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now())) } catch { /* ignore */ }
}

export function trackSessionEnd() {
  send('session_end')
}
