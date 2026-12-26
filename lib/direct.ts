// Direct tender listings — vendor-posted tenders reviewed by PRAZ/eGP officers.
// Shared between API routes and client pages (pure functions, no server deps).

import { classifyTender } from './categories'
import type { TenderDetail, TenderSummary } from './types'

export type DirectTenderStatus = 'pending' | 'awaiting_payment' | 'published' | 'rejected' | 'closed'

export const PRIVATE_LISTING_FEE_USD = 20

export type DirectTender = {
  id: string
  org_id: string
  created_by: string
  title: string
  reference: string
  procuring_entity: string
  description: string
  category_names: string[]
  closing_ts: string | null
  closing_date: string
  delivery_location: string
  contact_email: string
  contact_phone: string
  status: DirectTenderStatus
  rejection_reason: string
  publish_fee_usd: number
  fee_paid: boolean
  published_at: string | null
  created_at: string
  updated_at: string
  /** embedded via select('*, organizations(name)') for officer views */
  organizations?: { name: string } | null
}

// Free accounts can browse private listings but the posting organisation and
// anything that enables off-platform contact (name, contacts, location,
// reference, submission internals) stay hidden until they upgrade to Pro+.
export const REDACTED_ENTITY = 'Private organisation'

export function redactDirect(row: DirectTender): DirectTender {
  return {
    ...row,
    org_id: '',
    created_by: '',
    reference: '',
    procuring_entity: REDACTED_ENTITY,
    delivery_location: '',
    contact_email: '',
    contact_phone: '',
    rejection_reason: '',
    publish_fee_usd: 0,
    fee_paid: true,
    organizations: null,
  }
}

export function directSummary(row: DirectTender): TenderSummary {
  const cls = classifyTender({
    title: `${row.title} ${row.description}`,
    categoryNames: row.category_names,
    categoryCodes: [],
  })
  return {
    id: `direct-${row.id}`,
    controlNumber: row.reference,
    title: row.title,
    categoryCodes: [],
    categoryNames: row.category_names,
    procuringEntity: row.procuring_entity,
    scope: '',
    publishDate: row.published_at ? row.published_at.slice(0, 10) : '',
    closingDate: row.closing_date || (row.closing_ts ? new Date(row.closing_ts).toLocaleString() : ''),
    closingTs: row.closing_ts ? Date.parse(row.closing_ts) : null,
    priorityCategories: [...cls.priority, ...cls.other],
    isPriority: cls.priority.length > 0,
    source: 'direct',
  }
}

// Present a direct listing in the same TenderDetail shape used by the eGP
// detail page so the plain-language guide and layout work unchanged.
export function directDetail(row: DirectTender): TenderDetail {
  return {
    ...directSummary(row),
    status: row.status.charAt(0).toUpperCase() + row.status.slice(1),
    bidValidityDays: '',
    lotType: '',
    procurementMethod: 'Direct listing',
    classOfProcurement: '',
    procurementRules: '',
    fundingSource: '',
    deliveryLocation: row.delivery_location,
    requiredSupplierCategories: row.category_names.join(', '),
    deliveryPeriod: '',
    contactPerson: [row.contact_email, row.contact_phone].filter(Boolean).join(' · '),
    dateCreated: row.created_at.slice(0, 10),
    entityAddress: '',
    projectName: row.title,
    description: row.description,
    lineItems: [],
    publishedDate: row.published_at ? row.published_at.slice(0, 10) : '',
    lastUpdated: row.updated_at ? row.updated_at.slice(0, 10) : '',
    bidFormFee: '0',
    spocFee: '',
    bidSecurity: '',
    siteVisit: '',
    approvedBudget: '',
    addendums: '',
    downloads: '',
    documents: [],
    sourceUrl: '',
  }
}
