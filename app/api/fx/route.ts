import { NextResponse } from 'next/server'
import { getFxRate } from '@/lib/fx'

export const dynamic = 'force-dynamic'

export async function GET() {
  return NextResponse.json(await getFxRate(), { headers: { 'Cache-Control': 'private, max-age=300' } })
}
