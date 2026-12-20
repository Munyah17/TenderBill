import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import type { HeroBanner } from '@/lib/workspace'

export const HERO_BANNER_BUCKET = 'hero-banners'
export const HERO_BANNER_LIMIT = 10
const SIGNED_IMAGE_SECONDS = 60 * 60

export type HeroBannerRow = Omit<HeroBanner, 'image_url'> & {
  image_path: string | null
  image_name: string | null
  image_type: string | null
  image_size: number | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

const BANNER_COLUMNS = [
  'id', 'eyebrow', 'title', 'subtitle', 'primary_label', 'primary_href',
  'secondary_label', 'secondary_href', 'image_path', 'image_name', 'image_type',
  'image_size', 'image_alt', 'is_active', 'sort_order', 'created_by', 'updated_by',
  'created_at', 'updated_at',
].join(',')

async function signedImageUrl(client: SupabaseClient, path: string | null) {
  if (!path) return null
  const { data, error } = await client.storage
    .from(HERO_BANNER_BUCKET)
    .createSignedUrl(path, SIGNED_IMAGE_SECONDS)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

function publicBanner(row: HeroBannerRow, imageUrl: string | null): HeroBanner {
  return {
    id: row.id,
    eyebrow: row.eyebrow,
    title: row.title,
    subtitle: row.subtitle,
    primary_label: row.primary_label,
    primary_href: row.primary_href,
    secondary_label: row.secondary_label,
    secondary_href: row.secondary_href,
    image_url: imageUrl,
    image_alt: row.image_alt,
    is_active: row.is_active,
    sort_order: row.sort_order,
    image_name: row.image_name,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function serializeHeroBanner(client: SupabaseClient, row: HeroBannerRow) {
  return publicBanner(row, await signedImageUrl(client, row.image_path))
}

async function serializeBanners(client: SupabaseClient, rows: HeroBannerRow[]) {
  return Promise.all(rows.map(async (row) => serializeHeroBanner(client, row)))
}

export async function listPublicHeroBanners(): Promise<HeroBanner[]> {
  const client = createAdminClient()
  if (!client) return []
  const { data, error } = await client
    .from('hero_banners')
    .select(BANNER_COLUMNS)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
    .limit(HERO_BANNER_LIMIT)
  if (error) throw error
  return serializeBanners(client, (data ?? []) as unknown as HeroBannerRow[])
}

export async function listAdminHeroBanners(): Promise<HeroBanner[]> {
  const client = createAdminClient()
  if (!client) return []
  const { data, error } = await client
    .from('hero_banners')
    .select(BANNER_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return serializeBanners(client, (data ?? []) as unknown as HeroBannerRow[])
}
