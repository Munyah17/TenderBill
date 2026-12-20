import { logAudit, requirePermission } from '@/lib/auth'
import { HERO_BANNER_BUCKET, serializeHeroBanner, type HeroBannerRow } from '@/lib/hero-banners-server'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, found, json, uuid } from '@/lib/workspace-api'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 60_000
const requestWindows = new Map<string, { count: number; resetAt: number }>()
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])

function rateLimit(userId: string) {
  const now = Date.now()
  const entry = requestWindows.get(userId)
  if (!entry || entry.resetAt <= now) {
    requestWindows.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return
  }
  entry.count++
  if (entry.count > RATE_LIMIT) throw new ApiError(429, 'Too many banner uploads — try again shortly')
}

function matchesSignature(bytes: Uint8Array, signature: number[], offset = 0) {
  return signature.every((byte, index) => bytes[offset + index] === byte)
}

async function validImage(file: File) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (file.type === 'image/png') {
    return matchesSignature(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  }
  if (file.type === 'image/jpeg') return matchesSignature(bytes, [0xff, 0xd8, 0xff])
  if (file.type === 'image/webp') {
    return matchesSignature(bytes, [0x52, 0x49, 0x46, 0x46]) && matchesSignature(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  }
  return false
}

export const POST = api(async (request: Request) => {
  const result = await requirePermission('admin.content')
  if (!result.ok) return result.response
  const { ctx } = result
  rateLimit(ctx.user.id)
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > MAX_IMAGE_BYTES + 64 * 1024) throw new ApiError(413, 'Banner image is too large')
  const form = await request.formData().catch(() => null)
  if (!form) throw new ApiError(400, 'Expected multipart form data')

  const id = uuid(form.get('banner_id'), 'banner_id')
  const altRaw = form.get('image_alt')
  const imageAlt = typeof altRaw === 'string' ? altRaw.trim() : ''
  if (imageAlt.length > 200) throw new ApiError(400, 'image_alt must be 200 characters or fewer')
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) throw new ApiError(400, 'file is required')
  if (file.size > MAX_IMAGE_BYTES) throw new ApiError(400, 'Banner images are limited to 5 MB')
  if (!ALLOWED_TYPES.has(file.type)) throw new ApiError(400, 'Use a PNG, JPEG or WebP banner image')
  if (!(await validImage(file))) throw new ApiError(400, 'The uploaded file is not a valid image')

  const { data: existing, error: loadError } = await client.from('hero_banners')
    .select('id, image_path').eq('id', id).maybeSingle()
  if (loadError) throw new ApiError(502, 'Could not load the hero banner')
  found(existing, 'Hero banner')

  const path = `${id}/${crypto.randomUUID()}`
  const { error: uploadError } = await client.storage.from(HERO_BANNER_BUCKET).upload(path, file, {
    contentType: file.type,
    cacheControl: '3600',
    upsert: false,
  })
  if (uploadError) {
    console.error('Hero banner image upload failed:', uploadError.message)
    throw new ApiError(502, 'Could not upload the banner image')
  }

  const { data: row, error: updateError } = await client.from('hero_banners').update({
    image_path: path,
    image_name: file.name.slice(0, 255),
    image_type: file.type,
    image_size: file.size,
    image_alt: imageAlt,
    updated_by: ctx.user.id,
  }).eq('id', id).select('*').single()

  if (updateError) {
    await client.storage.from(HERO_BANNER_BUCKET).remove([path])
    console.error('Could not attach hero banner image:', updateError.code || updateError.message)
    throw new ApiError(502, 'Could not attach the banner image')
  }

  const previousPath = (existing as { image_path: string | null }).image_path
  if (previousPath && previousPath !== path) {
    const { error } = await client.storage.from(HERO_BANNER_BUCKET).remove([previousPath])
    if (error) console.error('Could not remove replaced hero banner image:', error.message)
  }

  await logAudit({
    userId: ctx.user.id,
    action: 'hero_banner.image_uploaded',
    entity: 'hero_banner',
    entityId: id,
    meta: { file_name: file.name.slice(0, 255), file_size: file.size },
  })
  return json(await serializeHeroBanner(client, row as HeroBannerRow), 201)
})
