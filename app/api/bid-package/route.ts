import { logAudit, requireAuth } from '@/lib/auth'
import { buildWordDocument, createBidPackageZip } from '@/lib/bid-package'
import { directDetail, type DirectTender } from '@/lib/direct'
import {
  buildDocumentHtml,
  validateBidDocDetailed,
  type BidFacts,
  type ChecklistItem,
  type DocData,
  type PriceRow,
} from '@/lib/docgen'
import { getTenderDetail } from '@/lib/egp'
import { isPro } from '@/lib/permissions'
import type { TenderDetail } from '@/lib/types'
import { api, ApiError, dbData, found, json } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

const CURRENCIES = new Set(['USD', 'ZWG', 'ZAR', 'EUR', 'GBP'])
const FORMATS = new Set(['html', 'doc', 'zip'])
const MAX_PAYLOAD_BYTES = 256 * 1024
const MAX_ATTACHMENTS = 25
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
const MAX_TOTAL_ATTACHMENT_BYTES = 60 * 1024 * 1024
const MAX_REQUEST_BYTES = MAX_TOTAL_ATTACHMENT_BYTES + MAX_PAYLOAD_BYTES + 64 * 1024
const RATE_LIMIT = 20
const RATE_WINDOW_MS = 60_000
const requestWindows = new Map<string, { count: number; resetAt: number }>()

const COMPANY_STRING_FIELDS = [
  'name',
  'regNumber',
  'taxNumber',
  'prazCategory',
  'address',
  'city',
  'phone',
  'email',
  'contactPerson',
  'signatory',
  'signatoryTitle',
  'bankName',
  'bankAccount',
  'experience',
] as const

type SignedInSupabase = Extract<Awaited<ReturnType<typeof requireAuth>>, { ok: true }>['supabase']
type OutputFormat = 'html' | 'doc' | 'zip'

function rateLimit(userId: string) {
  const now = Date.now()
  const entry = requestWindows.get(userId)
  if (!entry || entry.resetAt <= now) {
    requestWindows.set(userId, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return
  }
  entry.count++
  if (entry.count > RATE_LIMIT) throw new ApiError(429, 'Too many document generation requests — try again shortly')
}

function badInput(message: string): never {
  throw new ApiError(400, message)
}

function objectValue(value: unknown, key: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) badInput(`${key} must be an object`)
  return value as Record<string, unknown>
}

function boundedText(value: unknown, key: string, max = 1000): string {
  if (typeof value !== 'string' || value.includes('\0') || value.length > max) badInput(`Invalid ${key}`)
  return value.trim()
}

function boundedNumber(value: unknown, key: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) badInput(`Invalid ${key}`)
  return value
}

function booleanValue(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') badInput(`Invalid ${key}`)
  return value
}

function payloadObject(form: FormData): Record<string, unknown> {
  const raw = form.get('payload')
  if (typeof raw !== 'string' || !raw || raw.length > MAX_PAYLOAD_BYTES) badInput('Invalid bid package payload')
  try {
    return objectValue(JSON.parse(raw), 'payload')
  } catch {
    badInput('Invalid bid package payload')
  }
}

function parseCompany(value: unknown): DocData['company'] {
  const raw = objectValue(value, 'company')
  const company = {} as Record<(typeof COMPANY_STRING_FIELDS)[number], string>
  for (const key of COMPANY_STRING_FIELDS) {
    company[key] = boundedText(raw[key] ?? '', `company.${key}`, key === 'experience' ? 20_000 : 2_000)
  }
  return { ...company, vatRegistered: booleanValue(raw.vatRegistered ?? false, 'company.vatRegistered') }
}

function parsePrices(value: unknown): PriceRow[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 500) badInput('prices must contain 1–500 items')
  return value.map((item, index) => {
    const raw = objectValue(item, `prices.${index}`)
    return {
      itemNo: boundedText(raw.itemNo, `prices.${index}.itemNo`, 100),
      description: boundedText(raw.description, `prices.${index}.description`, 5_000),
      quantity: boundedNumber(raw.quantity, `prices.${index}.quantity`, 0, 1_000_000),
      unit: boundedText(raw.unit, `prices.${index}.unit`, 100),
      unitPrice: boundedNumber(raw.unitPrice, `prices.${index}.unitPrice`, 0, 1_000_000_000_000),
    }
  })
}

function parseChecklist(value: unknown): ChecklistItem[] {
  if (!Array.isArray(value) || value.length > 100) badInput('checklist must contain at most 100 items')
  return value.map((item, index) => {
    const raw = objectValue(item, `checklist.${index}`)
    return {
      id: boundedText(raw.id, `checklist.${index}.id`, 100),
      label: boundedText(raw.label, `checklist.${index}.label`, 1_000),
      hint: raw.hint == null ? undefined : boundedText(raw.hint, `checklist.${index}.hint`, 2_000),
      required: booleanValue(raw.required, `checklist.${index}.required`),
      checked: booleanValue(raw.checked, `checklist.${index}.checked`),
    }
  })
}

function parseFacts(value: unknown): BidFacts | undefined {
  if (value == null) return undefined
  const raw = objectValue(value, 'facts')
  const optText = (v: unknown, key: string, max = 1200) =>
    v == null ? undefined : boundedText(v, key, max)
  const optNum = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 10000 ? Math.floor(v) : undefined
  const textList = (v: unknown, key: string, maxItems: number) =>
    !Array.isArray(v)
      ? []
      : v.slice(0, maxItems).map((s, i) => boundedText(s, `${key}.${i}`, 1000)).filter(Boolean)
  const specItems = !Array.isArray(raw.specItems)
    ? []
    : raw.specItems.slice(0, 80).map((item, i) => {
        const r = objectValue(item, `facts.specItems.${i}`)
        const qty = typeof r.quantity === 'number' && Number.isFinite(r.quantity) ? r.quantity : 0
        return {
          itemNo: boundedText(r.itemNo, `facts.specItems.${i}.itemNo`, 30),
          description: boundedText(r.description, `facts.specItems.${i}.description`, 600),
          quantity: Math.min(Math.max(qty, 0), 1_000_000),
        }
      })
  return {
    bidValidityDays: optNum(raw.bidValidityDays),
    deliveryDays: optNum(raw.deliveryDays),
    currency: optText(raw.currency, 'facts.currency', 20),
    prazCategory: optText(raw.prazCategory, 'facts.prazCategory', 30),
    paymentTermsNote: optText(raw.paymentTermsNote, 'facts.paymentTermsNote'),
    copiesNote: optText(raw.copiesNote, 'facts.copiesNote'),
    submissionChannel: optText(raw.submissionChannel, 'facts.submissionChannel', 300),
    disqualifiers: textList(raw.disqualifiers, 'facts.disqualifiers', 10),
    evaluationCriteria: textList(raw.evaluationCriteria, 'facts.evaluationCriteria', 30),
    specItems,
  }
}

async function loadTender(tenderId: string, supabase: SignedInSupabase): Promise<TenderDetail> {
  if (tenderId.startsWith('direct-') || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenderId)) {
    const id = tenderId.replace(/^direct-/, '')
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) badInput('Invalid direct tender id')
    const row = found(
      dbData(await supabase.from('direct_tenders').select('*').eq('id', id).maybeSingle()) as DirectTender | null,
      'Listing',
    )
    return directDetail(row)
  }
  if (!/^\d+$/.test(tenderId)) badInput('Invalid tender id')
  try {
    return await getTenderDetail(tenderId)
  } catch {
    throw new ApiError(502, 'Could not load the tender details')
  }
}

function attachmentsFrom(form: FormData, format: OutputFormat): File[] {
  const files = form.getAll('attachments')
  if (!files.length) return []
  if (format !== 'zip') badInput('Supporting files can only be sent with the ZIP package')
  if (files.length > MAX_ATTACHMENTS) throw new ApiError(400, `Attach at most ${MAX_ATTACHMENTS} supporting files`)
  let total = 0
  return files.map((file) => {
    if (!(file instanceof File)) badInput('Invalid supporting file')
    total += file.size
    if (file.size > MAX_ATTACHMENT_BYTES) throw new ApiError(400, `Each supporting file must be at most 15 MB`)
    if (total > MAX_TOTAL_ATTACHMENT_BYTES) throw new ApiError(400, `Supporting files must total at most 60 MB`)
    return file
  })
}

function fileResponse(body: BodyInit, contentType: string, filename: string) {
  const safeFilename = filename.replace(/[^\w.-]+/g, '_') || 'bid-package'
  return new Response(body, {
    headers: {
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'private, no-store',
    },
  })
}

export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  rateLimit(ctx.user.id)
  if (!isPro(ctx)) throw new ApiError(402, 'Tender document generation is a paid feature — upgrade to use it')

  const contentLength = Number(request.headers.get('content-length') ?? 0)
  if (contentLength > MAX_REQUEST_BYTES) throw new ApiError(413, 'Bid package request is too large')
  const form = await request.formData().catch(() => badInput('Expected a multipart bid package request'))
  const payload = payloadObject(form)
  const format = boundedText(payload.format, 'format', 10)
  if (!FORMATS.has(format)) badInput('Invalid output format')

  const tenderId = boundedText(payload.tender_id, 'tender_id', 100)
  const currency = boundedText(payload.currency, 'currency', 10)
  if (!CURRENCIES.has(currency)) badInput('Invalid currency')

  const tender = await loadTender(tenderId, supabase)
  const docData: DocData = {
    tender,
    company: parseCompany(payload.company),
    prices: parsePrices(payload.prices),
    currency,
    vatRate: boundedNumber(payload.vatRate, 'vatRate', 0, 100),
    includeVat: booleanValue(payload.includeVat, 'includeVat'),
    checklist: parseChecklist(payload.checklist),
    facts: parseFacts(payload.facts),
  }

  const validation = validateBidDocDetailed(docData)
  if (validation.errors.length) {
    return json({ error: 'Complete the required bid information before generating documents', issues: validation.errors }, 400)
  }

  const attachments = attachmentsFrom(form, format as OutputFormat)
  if (format === 'html') {
    return new Response(buildDocumentHtml(docData), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' },
    })
  }

  await logAudit({
    orgId: ctx.activeOrgId,
    userId: ctx.user.id,
    action: `bid_package.${format}.generated`,
    entity: 'tender',
    entityId: tender.id,
  })

  if (format === 'doc') {
    const title = `Bid-${tender.controlNumber || tender.id}`
    const doc = buildWordDocument(title, buildDocumentHtml(docData))
    return fileResponse(`\ufeff${doc}`, 'application/msword', `${title.replace(/[^\w/-]+/g, '_')}.doc`)
  }

  const zip = await createBidPackageZip(docData, attachments)
  return fileResponse(new Blob([zip.data], { type: 'application/zip' }), 'application/zip', zip.name)
})
