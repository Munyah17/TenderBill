/** eGP award notice — who won the tender and when */
export interface AwardNotice {
  noticeId: string
  tenderId: string
  title: string
  awardee: string
  awardDate: string
  sourceUrl: string
}

export interface TenderSummary {
  id: string
  controlNumber: string
  title: string
  categoryCodes: string[]
  categoryNames: string[]
  procuringEntity: string
  scope: string
  publishDate: string
  closingDate: string
  closingTs: number | null
  priorityCategories: string[]
  isPriority: boolean
  /** 'egp' = scraped from the eGP portal, 'direct' = vendor-posted listing */
  source: 'egp' | 'direct'
  /** Approved contract budget as published on eGP — only present on some tenders */
  approvedBudget?: string
  /** Award outcome — present when eGP has published an award notice */
  award?: AwardNotice
}

export interface LineItem {
  itemNo: string
  unspsc: string
  lotName: string
  lotDescription: string
  quantity: string
  unitOfMeasure: string
}

export interface TenderDetail extends TenderSummary {
  status: string
  bidValidityDays: string
  lotType: string
  procurementMethod: string
  classOfProcurement: string
  procurementRules: string
  fundingSource: string
  deliveryLocation: string
  requiredSupplierCategories: string
  deliveryPeriod: string
  contactPerson: string
  dateCreated: string
  entityAddress: string
  projectName: string
  description: string
  lineItems: LineItem[]
  publishedDate: string
  lastUpdated: string
  bidFormFee: string
  spocFee: string
  bidSecurity: string
  siteVisit: string
  approvedBudget: string
  addendums: string
  downloads: string
  documents: { name: string; url: string }[]
  sourceUrl: string
  /** Award outcome — merged from the award-notice feed when published */
  award?: AwardNotice
}

export interface ScanState {
  status: 'idle' | 'scanning' | 'done' | 'error'
  pagesDone: number
  pagesTotal: number
  tendersFound: number
  startedAt: string | null
  finishedAt: string | null
  error: string | null
}
