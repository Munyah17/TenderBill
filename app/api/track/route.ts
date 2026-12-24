import { createAdminClient } from '@/lib/supabase/admin'
import { getUser } from '@/lib/supabase/server'
import { api, ApiError, bodyObject, fields, flag, json, oneOf, text, uuid } from '@/lib/workspace-api'
import {
  clientCountry, clientIp, parseUserAgent, rateLimit, recordHit, referrerHost,
  TRACK_EVENT_TYPES, type TrackEventType,
} from '@/lib/analytics'

const UTM_KEYS = ['source', 'medium', 'campaign', 'term', 'content'] as const

function metaObject(value: unknown, key: string): Record<string, unknown> {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new ApiError(400, `${key} must be an object`)
  const raw = JSON.stringify(value)
  if (raw.length > 4000) throw new ApiError(400, `${key} is too large`)
  return value as Record<string, unknown>
}

function attrObject(value: unknown): Record<string, unknown> {
  if (value == null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

// Public analytics ingest. Rate-limited, strictly validated, and authenticated
// attribution comes from the session cookie server-side — never the payload.
export const POST = api(async (request: Request) => {
  const ip = clientIp(request) || 'unknown'
  if (!rateLimit(`track:${ip}`, 120, 60_000)) return json({ ok: true }, 202)

  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const body = await bodyObject(request)
  const parsed = fields(body, {
    v: uuid,
    s: uuid,
    type: oneOf(TRACK_EVENT_TYPES),
    path: (value, key) => text(value, key).slice(0, 300),
    meta: metaObject,
  })
  if (!parsed.v || !parsed.s || !parsed.type) throw new ApiError(400, 'Missing required tracking fields')
  const attr = attrObject(body.attr)
  const utm: Record<string, string> = {}
  const rawUtm = attrObject(attr.utm)
  for (const key of UTM_KEYS) {
    const v = rawUtm[key]
    if (typeof v === 'string' && v.trim()) utm[key] = v.trim().slice(0, 120)
  }
  const referrer = typeof attr.referrer === 'string' ? attr.referrer.slice(0, 500) : ''
  const user = await getUser()

  await recordHit(client, {
    session: parsed.s!,
    visitor: parsed.v!,
    user: user?.id ?? null,
    type: parsed.type as TrackEventType,
    path: parsed.path ?? '',
    meta: parsed.meta ?? {},
    landing: typeof attr.landing === 'string' ? attr.landing.slice(0, 300) : '',
    referrer,
    referrerHost: referrerHost(referrer),
    utm,
    isNew: flag(attr.isNew ?? false, 'attr.isNew'),
  }, parseUserAgent(request.headers.get('user-agent') ?? ''), clientCountry(request))

  return json({ ok: true })
})
