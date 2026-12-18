import { NextResponse } from 'next/server'
import { getTenderDetail } from '@/lib/egp'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid tender id' }, { status: 400 })
  }
  try {
    const detail = await getTenderDetail(id)
    return NextResponse.json({ tender: detail })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to fetch tender' },
      { status: 502 },
    )
  }
}
