import { logAudit, requirePermission } from '@/lib/auth'
import {
  HERO_BANNER_BUCKET,
  HERO_BANNER_LIMIT,
  listAdminHeroBanners,
  serializeHeroBanner,
  type HeroBannerRow,
} from '@/lib/hero-banners-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, bodyObject, flag, found, json, nonempty, oneOf, requiredText, text, uuid } from '@/lib/workspace-api'

const RATE_LIMIT = 30
const RATE_WINDOW_MS = 60_000
const requestWindows = new Map<string, { count: number; resetAt: number }>()

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>
type BannerEditable = {
  eyebrow: string
  title: string
  subtitle: string
  primary_label: string
  primary_href: string
  secondary_label: string
  secondary_href: string
  image_alt: string
  is_active: boolean
  sort_order: number
}

function rateLimit(userId: string) {
  const now = Date.now()
  const entry = requestWindows.get(userId)
  if (!entry || entry.resetAt <= now) {
    requestWindows.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return
  }
  entry.count++
  if (entry.count > RATE_LIMIT) throw new ApiError(429, 'Too many banner changes — try again shortly')
}

function adminClient(): AdminClient {
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')
  return client
}

function boundedText(value: unknown, key: string, max: number): string {
  const result = text(value, key)
  if (result.length > max) throw new ApiError(400, `${key} must be ${max} characters or fewer`)
  return result
}

function href(value: unknown, key: string): string {
  const result = boundedText(value, key, 500)
  if (!result) return ''
  const internal = result.startsWith('/') && !result.startsWith('//')
  const anchor = result.startsWith('#')
  const external = result.startsWith('https://')
  if (!internal && !anchor && !external) {
    throw new ApiError(400, `${key} must be an internal link or a secure https:// link`)
  }
  return result
}

function optionalBounded(body: Record<string, unknown>, key: string, max: number): string | undefined {
  return key in body ? boundedText(body[key], key, max) : undefined
}

function optionalHref(body: Record<string, unknown>, key: string): string | undefined {
  return key in body ? href(body[key], key) : undefined
}

function optionalSort(body: Record<string, unknown>): number | undefined {
  if (!('sort_order' in body)) return undefined
  const value = body.sort_order
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 999) {
    throw new ApiError(400, 'sort_order must be an integer from 1 to 999')
  }
  return value
}

function editableFields(body: Record<string, unknown>): Partial<BannerEditable> {
  return {
    eyebrow: optionalBounded(body, 'eyebrow', 80),
    title: 'title' in body ? boundedText(requiredText(body.title, 'title'), 'title', 160) : undefined,
    subtitle: optionalBounded(body, 'subtitle', 500),
    primary_label: optionalBounded(body, 'primary_label', 60),
    primary_href: optionalHref(body, 'primary_href'),
    secondary_label: optionalBounded(body, 'secondary_label', 60),
    secondary_href: optionalHref(body, 'secondary_href'),
    image_alt: optionalBounded(body, 'image_alt', 200),
    is_active: 'is_active' in body ? flag(body.is_active, 'is_active') : undefined,
    sort_order: optionalSort(body),
  }
}

function compactFields(fields: Partial<BannerEditable>) {
  return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as Partial<BannerEditable>
}

function validateCtas(banner: Pick<BannerEditable, 'primary_label' | 'primary_href' | 'secondary_label' | 'secondary_href'>) {
  if ((banner.primary_label === '') !== (banner.primary_href === '')) {
    throw new ApiError(400, 'Primary button label and link must be provided together')
  }
  if ((banner.secondary_label === '') !== (banner.secondary_href === '')) {
    throw new ApiError(400, 'Secondary button label and link must be provided together')
  }
}

async function dbResult<T>(result: PromiseLike<{ data: T; error: { message?: string; code?: string } | null }>, label: string) {
  const { data, error } = await result
  if (!error) return data
  if (error.message?.includes('At most 10 hero banners')) {
    throw new ApiError(400, `At most ${HERO_BANNER_LIMIT} hero banners can be active`)
  }
  if (error.code === '23514') throw new ApiError(400, 'Invalid hero banner content')
  console.error(`Hero banner database request failed (${label}):`, error.code || error.message)
  throw new ApiError(502, 'Could not complete the banner request')
}

async function activeCount(client: AdminClient, excludeId?: string) {
  let query = client.from('hero_banners').select('id', { count: 'exact', head: true }).eq('is_active', true)
  if (excludeId) query = query.neq('id', excludeId)
  const { count, error } = await query
  if (error) {
    console.error('Could not count active hero banners:', error.code || error.message)
    throw new ApiError(502, 'Could not complete the banner request')
  }
  return count ?? 0
}

async function ensureActiveCapacity(client: AdminClient, excludeId?: string) {
  if (await activeCount(client, excludeId) >= HERO_BANNER_LIMIT) {
    throw new ApiError(400, `At most ${HERO_BANNER_LIMIT} hero banners can be active`)
  }
}

async function findBanner(client: AdminClient, id: string) {
  const row = await dbResult(client.from('hero_banners').select('*').eq('id', id).maybeSingle(), 'load')
  return found(row as HeroBannerRow | null, 'Hero banner')
}

async function removeImageObject(client: AdminClient, path: string | null) {
  if (!path) return
  const { error } = await client.storage.from(HERO_BANNER_BUCKET).remove([path])
  if (error) console.error('Could not remove replaced hero banner image:', error.message)
}

export const GET = api(async () => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  adminClient()
  return json(await listAdminHeroBanners())
})

export const POST = api(async (request: Request) => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const { ctx } = result
  rateLimit(ctx.user.id)
  const client = adminClient()
  const body = await bodyObject(request)
  const input = compactFields(editableFields(body))
  const title = input.title
  if (!title) throw new ApiError(400, 'title is required')

  const isActive = input.is_active ?? true
  if (isActive) await ensureActiveCapacity(client)
  const { data: last } = await client.from('hero_banners').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle()
  const banner = {
    eyebrow: input.eyebrow ?? '',
    title,
    subtitle: input.subtitle ?? '',
    primary_label: input.primary_label ?? '',
    primary_href: input.primary_href ?? '',
    secondary_label: input.secondary_label ?? '',
    secondary_href: input.secondary_href ?? '',
    image_alt: input.image_alt ?? '',
    is_active: isActive,
    sort_order: input.sort_order ?? ((last as { sort_order?: number } | null)?.sort_order ?? 0) + 1,
    created_by: ctx.user.id,
    updated_by: ctx.user.id,
  } satisfies BannerEditable & { created_by: string; updated_by: string }
  validateCtas(banner)

  const row = await dbResult(client.from('hero_banners').insert(banner).select('*').single(), 'create')
  await logAudit({ userId: ctx.user.id, action: 'hero_banner.created', entity: 'hero_banner', entityId: (row as HeroBannerRow).id })
  return json(await serializeHeroBanner(client, row as HeroBannerRow), 201)
})

export const PATCH = api(async (request: Request) => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const { ctx } = result
  rateLimit(ctx.user.id)
  const client = adminClient()
  const body = await bodyObject(request)
  const action = body.action === undefined ? 'update' : oneOf(['update', 'move', 'remove_image'] as const)(body.action, 'action')
  const id = uuid(body.id, 'id')

  if (action === 'move') {
    const direction = oneOf(['up', 'down'] as const)(body.direction, 'direction')
    const rows = await dbResult(client.from('hero_banners').select('id, sort_order').order('sort_order').order('created_at'), 'reorder') as Pick<HeroBannerRow, 'id' | 'sort_order'>[]
    const index = rows.findIndex((row) => row.id === id)
    const target = direction === 'up' ? index - 1 : index + 1
    if (index < 0) throw new ApiError(404, 'Hero banner not found')
    if (target < 0 || target >= rows.length) throw new ApiError(400, `Cannot move the banner ${direction}`)
    const [row] = rows.splice(index, 1)
    rows.splice(target, 0, row)
    for (const [position, item] of rows.entries()) {
      const order = position + 1
      if (item.sort_order === order) continue
      await dbResult(client.from('hero_banners').update({ sort_order: order, updated_by: ctx.user.id }).eq('id', item.id), 'reorder')
    }
    await logAudit({ userId: ctx.user.id, action: 'hero_banner.reordered', entity: 'hero_banner', entityId: id })
    return json({ ok: true })
  }

  const existing = await findBanner(client, id)
  if (action === 'remove_image') {
    const row = await dbResult(client.from('hero_banners').update({
      image_path: null,
      image_name: null,
      image_type: null,
      image_size: null,
      updated_by: ctx.user.id,
    }).eq('id', id).select('*').single(), 'remove_image')
    await removeImageObject(client, existing.image_path)
    await logAudit({ userId: ctx.user.id, action: 'hero_banner.image_removed', entity: 'hero_banner', entityId: id })
    return json(await serializeHeroBanner(client, row as HeroBannerRow))
  }

  const patch = compactFields(editableFields(body))
  nonempty(patch)
  const merged = { ...existing, ...patch }
  validateCtas(merged)
  if (merged.is_active && !existing.is_active) await ensureActiveCapacity(client, id)

  const row = await dbResult(client.from('hero_banners').update({ ...patch, updated_by: ctx.user.id })
    .eq('id', id).select('*').maybeSingle(), 'update')
  await logAudit({ userId: ctx.user.id, action: 'hero_banner.updated', entity: 'hero_banner', entityId: id, meta: patch })
  return json(await serializeHeroBanner(client, row as HeroBannerRow))
})

export const DELETE = api(async (request: Request) => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const { ctx } = result
  rateLimit(ctx.user.id)
  const client = adminClient()
  const id = uuid((await bodyObject(request)).id, 'id')
  const existing = await findBanner(client, id)

  await dbResult(client.from('hero_banners').delete().eq('id', id).select('id').maybeSingle(), 'delete')
  await removeImageObject(client, existing.image_path)
  await logAudit({ userId: ctx.user.id, action: 'hero_banner.deleted', entity: 'hero_banner', entityId: id })
  return json({ ok: true })
})
