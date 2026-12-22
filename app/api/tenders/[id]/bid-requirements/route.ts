import { NextResponse } from 'next/server'
import { extractBidRequirements, extractRequirementsFromFile } from '@/lib/bid-requirements'
import { getTenderDetail } from '@/lib/egp'

export const dynamic = 'force-dynamic'

// Accepts the supplier's own copy of the bidding document (downloaded from eGP
// "My Opportunities") and returns the exact required-documents list.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid tender id' }, { status: 400 })
  }
  const form = await request.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: 'Attach the bidding document as "file".' }, { status: 400 })
  }
  if (file.size > 25 * 1024 * 1024) {
    return NextResponse.json({ error: 'File too large (25 MB max).' }, { status: 413 })
  }
  const result = await extractRequirementsFromFile(file)
  if (!result) {
    return NextResponse.json({
      requirements: [],
      sourceDoc: file.name,
      error: 'Could not find a required-documents list in that file — it may be scanned (image-only) or not a standard bidding document.',
    })
  }
  return NextResponse.json({ requirements: result.requirements, sourceDoc: result.sourceDoc, facts: result.facts ?? null })
}

// Downloads the tender's own bidding document and returns the list of documents
// it asks bidders to return ("completing and returning the following
// documentation:" in the SBD). Drives a tender-specific bid checklist.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!/^\d+$/.test(id)) {
    return NextResponse.json({ error: 'Invalid tender id' }, { status: 400 })
  }
  try {
    const detail = await getTenderDetail(id)
    const result = await extractBidRequirements(detail)
    return NextResponse.json({ requirements: result?.requirements ?? [], sourceDoc: result?.sourceDoc ?? null, facts: result?.facts ?? null })
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Failed to analyse the tender document' },
      { status: 502 },
    )
  }
}
