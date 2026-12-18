import { NextResponse } from 'next/server'
import { cache, ensureScheduled } from '@/lib/egp'

export const dynamic = 'force-dynamic'

// Latest eGP award notices — who won which tender.
export async function GET() {
  ensureScheduled()
  const awards = [...cache.awardList].sort((a, b) => Number(b.noticeId) - Number(a.noticeId))
  return NextResponse.json({ awards: awards.slice(0, 100) })
}
