// Shared types for the paid document generators (BoQ, BoM, Invoice, Quotation)
// and the personalised tender preference feed.

export type DocKind = 'boq' | 'bom' | 'invoice' | 'quotation'

export const DOC_KIND_LABELS: Record<DocKind, string> = {
  boq: 'Bill of Quantities',
  bom: 'Bill of Materials',
  invoice: 'Invoice',
  quotation: 'Quotation',
}

export type DocLineItem = {
  description: string
  unit: string
  qty: number
  unitPrice: number
  estimate?: boolean // populated from the price-estimate database
}

export type DocPayload = {
  fromName: string
  fromDetails: string
  toName: string
  toDetails: string
  docNumber: string
  docDate: string
  dueDate: string       // invoices
  validityDays: string  // quotations
  currency: string
  vatEnabled: boolean
  vatRate: number
  notes: string
  items: DocLineItem[]
}

export const EMPTY_PAYLOAD: DocPayload = {
  fromName: '', fromDetails: '', toName: '', toDetails: '',
  docNumber: '', docDate: '', dueDate: '', validityDays: '30',
  currency: 'USD', vatEnabled: true, vatRate: 15, notes: '', items: [],
}

export function lineAmount(item: DocLineItem) {
  return (item.qty || 0) * (item.unitPrice || 0)
}

export function docTotals(items: DocLineItem[], vatEnabled: boolean, vatRate: number) {
  const subtotal = items.reduce((sum, item) => sum + lineAmount(item), 0)
  const vat = vatEnabled ? (subtotal * vatRate) / 100 : 0
  return { subtotal, vat, total: subtotal + vat }
}

export type GeneratedDoc = {
  id: string
  org_id: string | null
  user_id: string
  kind: DocKind
  title: string
  payload: DocPayload
  created_at: string
  updated_at: string
}

// ============ tender preferences ============
export const PROCUREMENT_TYPES = [
  { id: 'goods', label: 'Goods & Supplies', keywords: /\b(supply|supply and delivery|procurement of|equipment|goods|materials|stationery|furniture|vehicle|computer|laptop|solar|provision)/i },
  { id: 'works', label: 'Construction & Works', keywords: /\b(construction|works|civil|building|road|renovation|drilling|borehole|fencing|rehabilitation|plumbing|electrical installation)/i },
  { id: 'services', label: 'Services', keywords: /\b(service|services|maintenance|repair|cleaning|security services|transport|catering|insurance|printing|serving)/i },
  { id: 'consultancy', label: 'Consultancy', keywords: /\b(consult|feasibility|study|survey|assessment|audit|evaluation|training|research|expression of interest|eoi\b)/i },
] as const

export type ProcurementTypeId = (typeof PROCUREMENT_TYPES)[number]['id']

export type TenderPreferences = {
  categories: string[]
  types: string[]
  keywords: string[]
}

export const EMPTY_PREFERENCES: TenderPreferences = { categories: [], types: [], keywords: [] }

export function parsePreferences(raw: unknown): TenderPreferences {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const list = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && Boolean(x.trim())) : []
  return { categories: list(p.categories), types: list(p.types), keywords: list(p.keywords) }
}

export type PriceRegion = 'zw' | 'za' | 'cn'

export const PRICE_REGIONS: { id: PriceRegion; label: string }[] = [
  { id: 'zw', label: 'Zimbabwe' },
  { id: 'za', label: 'South Africa' },
  { id: 'cn', label: 'China' },
]

export type PriceItem = {
  id: number
  category: string
  item: string
  spec: string
  unit: string
  price_zw: number
  price_za: number
  price_cn: number
  source_note: string
}
