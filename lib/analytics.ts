import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'

// First-party analytics helpers. All persistence goes through the
// service-role client + the analytics_hit RPC; no table grants exist for
// client roles. IPs are never stored — only the edge-provided country code.

export const TRACK_EVENT_TYPES = [
  'session_start', 'page_view', 'heartbeat', 'session_end',
  'tender_view', 'search', 'save_bid', 'watch_tender', 'lead_submit',
  'cta_click', 'outbound_click',
] as const
export type TrackEventType = (typeof TRACK_EVENT_TYPES)[number]

export interface ParsedUA {
  device: string
  browser: string
  os: string
}

export function parseUserAgent(ua: string): ParsedUA {
  const s = ua.toLowerCase()
  const device = /bot|crawler|spider|headless/.test(s)
    ? 'bot'
    : /ipad|tablet/.test(s)
      ? 'tablet'
      : /mobi|android|iphone|phone/.test(s)
        ? 'mobile'
        : 'desktop'
  const browser = /edg\//.test(s) ? 'Edge'
    : /opr\/|opera/.test(s) ? 'Opera'
    : /chrome\//.test(s) ? 'Chrome'
    : /safari\//.test(s) ? 'Safari'
    : /firefox\//.test(s) ? 'Firefox'
    : 'Other'
  const os = /windows/.test(s) ? 'Windows'
    : /android/.test(s) ? 'Android'
    : /iphone|ipad|ipod/.test(s) ? 'iOS'
    : /mac os|macintosh/.test(s) ? 'macOS'
    : /linux/.test(s) ? 'Linux'
    : 'Other'
  return { device, browser, os }
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for')
  return (fwd?.split(',')[0] ?? request.headers.get('x-real-ip') ?? '').trim()
}

export function clientCountry(request: Request): string {
  const code = request.headers.get('x-vercel-ip-country')
    ?? request.headers.get('cf-ipcountry')
    ?? ''
  return /^[A-Z]{2}$/i.test(code) ? code.toUpperCase() : ''
}

// Naive per-IP sliding-window limiter for public endpoints. Process-local —
// adequate for a single-region deployment; swap for a store if multi-region.
const buckets = new Map<string, { count: number; reset: number }>()
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  if (buckets.size > 10_000) buckets.clear()
  const b = buckets.get(key)
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs })
    return true
  }
  if (b.count >= limit) return false
  b.count += 1
  return true
}

export interface TrackHit {
  session: string
  visitor: string
  user: string | null
  type: TrackEventType
  path: string
  meta: Record<string, unknown>
  landing: string
  referrer: string
  referrerHost: string
  utm: Record<string, string>
  isNew: boolean
}

export async function recordHit(client: SupabaseClient, hit: TrackHit, ua: ParsedUA, country: string) {
  const { error } = await client.rpc('analytics_hit', {
    p_session: hit.session,
    p_visitor: hit.visitor,
    p_user: hit.user,
    p_type: hit.type,
    p_path: hit.path,
    p_meta: hit.meta,
    p_landing: hit.landing,
    p_referrer: hit.referrer,
    p_referrer_host: hit.referrerHost,
    p_utm: hit.utm,
    p_device: ua.device,
    p_browser: ua.browser,
    p_os: ua.os,
    p_country: country,
    p_is_new: hit.isNew,
  })
  if (error) console.error('[analytics] hit failed:', error.code)
}

export function referrerHost(referrer: string): string {
  if (!referrer) return ''
  try { return new URL(referrer).hostname.replace(/^www\./, '') } catch { return '' }
}
