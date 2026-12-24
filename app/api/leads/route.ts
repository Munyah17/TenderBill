import { createAdminClient } from '@/lib/supabase/admin'
import { getUser } from '@/lib/supabase/server'
import { api, ApiError, bodyObject, email, fields, flag, json, oneOf, text, uuid } from '@/lib/workspace-api'
import { clientCountry, clientIp, rateLimit } from '@/lib/analytics'

const LEAD_SOURCES = ['popup', 'exit_intent', 'inline', 'footer'] as const

function interests(value: unknown, key: string): string[] {
  if (!Array.isArray(value)) throw new ApiError(400, `${key} must be a list`)
  const items = value
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 30)
  return [...new Set(items)]
}

function optionalText(max: number) {
  return (value: unknown, key: string) => {
    if (value == null || value === '') return ''
    return text(value, key).slice(0, max)
  }
}

// Public marketing lead capture. Rate-limited, honeypotted, consent required.
export const POST = api(async (request: Request) => {
  const ip = clientIp(request) || 'unknown'
  if (!rateLimit(`leads:${ip}`, 10, 60_000)) throw new ApiError(429, 'Too many requests — try again in a minute')

  const body = await bodyObject(request)
  // Honeypot: real users never fill this; bots get a fake success.
  if (typeof body.website === 'string' && body.website.length > 0) return json({ ok: true })

  const parsed = fields(body, {
    email,
    full_name: optionalText(160),
    phone: optionalText(40),
    interests,
    source: (value, key) => oneOf(LEAD_SOURCES)(value, key),
    offer: optionalText(200),
    consent: flag,
    visitor_id: (value, key) => (value == null ? undefined : uuid(value, key)),
  })
  if (!parsed.email || !parsed.source) throw new ApiError(400, 'Email is required')
  if (parsed.consent !== true) throw new ApiError(400, 'Consent is required to join the list')

  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')
  const user = await getUser()

  const row = {
    email: parsed.email,
    full_name: parsed.full_name ?? '',
    phone: parsed.phone ?? '',
    interests: parsed.interests ?? [],
    source: parsed.source,
    offer: parsed.offer ?? '',
    consent: true,
    user_id: user?.id ?? null,
    visitor_id: parsed.visitor_id ?? null,
    country: clientCountry(request),
    updated_at: new Date().toISOString(),
  }
  const { error } = await client
    .from('lead_captures')
    .upsert(row, { onConflict: 'email,source', ignoreDuplicates: false })
  if (error) throw new ApiError(502, 'Could not save your details right now')

  return json({ ok: true })
})
