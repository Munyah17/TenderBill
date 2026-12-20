import { NextResponse } from 'next/server'
import { listPublicHeroBanners } from '@/lib/hero-banners-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const banners = await listPublicHeroBanners()
    return NextResponse.json({ banners }, {
      headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
    })
  } catch {
    console.error('Could not load hero banners')
    return NextResponse.json({ error: 'Could not load hero banners' }, { status: 500 })
  }
}
