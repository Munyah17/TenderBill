import { NextResponse } from 'next/server'
import { cache, getTenderDetail } from '@/lib/egp'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid tender id' }, { status: 400 })
  }
  try {
    const detail = await getTenderDetail(id)
    const award = cache.awards.get(id)
    return NextResponse.json({ tender: award ? { ...detail, award } : detail })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to fetch tender' },
      { status: 502 },
    )
  }
}
