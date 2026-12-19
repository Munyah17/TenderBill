import type { TenderDetail } from './types'

export type GlossaryCategory = 'Portal' | 'Fees & guarantees' | 'Process' | 'Documents' | 'Compliance' | 'Contract'

export interface GlossaryEntry {
  term: string
  category: GlossaryCategory
  explanation: string
  aliases?: string[]
  example?: string
}

export const TENDER_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'eGP',
    category: 'Portal',
    aliases: ['Electronic Government Procurement', 'e-GP', 'eGP portal'],
    explanation:
      'Electronic Government Procurement — Zimbabwe\'s official online procurement portal at egp.praz.org.zw, where public tenders are advertised and bids are submitted.',
    example: 'Log in to eGP, generate the invoice, pay the required fees, upload your bid and submit before closing.',
  },
  {
    term: 'PRAZ',
    category: 'Portal',
    aliases: ['Procurement Regulatory Authority of Zimbabwe', 'the Authority'],
    explanation:
      'Procurement Regulatory Authority of Zimbabwe — the public body that regulates procurement and administers the eGP portal and supplier registration.',
  },
  {
    term: 'PPDPA',
    category: 'Process',
    aliases: ['PPDPA Act', 'Public Procurement and Disposal of Public Assets Act'],
    explanation:
      'Public Procurement and Disposal of Public Assets Act [Chapter 22:23] — Zimbabwe\'s main law governing how public entities buy goods, works and services.',
  },
  {
    term: 'SPOC Fee',
    category: 'Fees & guarantees',
    aliases: ['SPOC', 'Special Procurement Oversight Committee', 'SPOC administration fee', 'SPOC review fee'],
    explanation:
      'An administration/review fee paid to PRAZ for a tender that is subject to scrutiny by the Special Procurement Oversight Committee (SPOC). SPOC reviews especially sensitive or high-value procurements. Pay the eGP invoice and attach proof to your bid.',
    example: 'If eGP shows “SPOC Fee: 400”, it means a US$400 review/administration fee is payable to PRAZ before submission.',
  },
  {
    term: 'Bid Form Fee',
    category: 'Fees & guarantees',
    aliases: ['Bid document fee', 'Tender document fee', 'bid form'],
    explanation:
      'The fee charged for accessing or purchasing the tender/bid document. Many eGP tenders show this as US$0, but always confirm in the tender document.',
  },
  {
    term: 'Establishment Fee',
    category: 'Fees & guarantees',
    aliases: ['Establishment Amount', 'Bid Establishment Fee', 'establishment amount domestic', 'establishment amount international'],
    explanation:
      'An eGP participation/administration charge that may be shown separately for domestic and international bidders. It is separate from the bid document fee and the SPOC review fee — check the generated eGP invoice before paying.',
  },
  {
    term: 'Bid Security / Bid Bond',
    category: 'Fees & guarantees',
    aliases: ['Bid Security', 'Bid Bond', 'bid security amount', 'surety'],
    explanation:
      'A financial guarantee submitted with a bid to assure the buyer you will not withdraw or refuse the contract if selected. It may be a bank guarantee, insurance bond or declared form. It is normally returned to unsuccessful bidders.',
  },
  {
    term: 'Contract Administration Fee',
    category: 'Fees & guarantees',
    aliases: ['Contract Admin Fee', 'administration fee'],
    explanation:
      'A fee that can be payable to PRAZ/eGP before a contract is signed or administered. Check the invoices generated on eGP so no required payment blocks contract signature.',
  },
  {
    term: 'Performance Security',
    category: 'Fees & guarantees',
    aliases: ['Performance Bond', 'performance guarantee'],
    explanation:
      'A guarantee required after award to protect the buyer if the winning supplier fails to perform the contract. It is different from bid security, which applies before award.',
  },
  {
    term: 'Procuring Entity',
    category: 'Process',
    aliases: ['procurement entity', 'buyer', 'contracting authority'],
    explanation:
      'The ministry, department, council, parastatal or public agency buying the goods, works or services — effectively your customer for that tender.',
  },
  {
    term: 'Tender Reference Number',
    category: 'Process',
    aliases: ['Procurement Reference Number', 'reference number', 'control number', 'tender number', 'PRN'],
    explanation:
      'The unique number assigned to the tender. Quote it exactly on bid documents, payments and correspondence so your submission is matched correctly.',
  },
  {
    term: 'Bid Validity Period',
    category: 'Process',
    aliases: ['Bid Validity', 'validity period', 'validity days'],
    explanation:
      'The number of days after closing that your prices and offer must remain fixed. If the tender says 90 days, you cannot change your bid price during that period.',
  },
  {
    term: 'Procurement Method',
    category: 'Process',
    aliases: ['procurement procedure'],
    explanation:
      'The procedure the buyer is using: competitive/open bidding, restricted/selective bidding, direct procurement, request for quotations and similar methods.',
  },
  {
    term: 'Competitive Bidding Method',
    category: 'Process',
    aliases: ['Open Tender', 'open bidding', 'competitive bidding'],
    explanation:
      'The normal public tender process where eligible registered suppliers can submit bids and the buyer evaluates them against the published criteria.',
  },
  {
    term: 'Restricted Bidding',
    category: 'Process',
    aliases: ['Selective Bidding', 'restricted tender', 'selective tender'],
    explanation:
      'A procurement method where only suppliers invited or shortlisted by the procuring entity may bid. It is not open to every registered supplier.',
  },
  {
    term: 'Direct Procurement Method',
    category: 'Process',
    aliases: ['Direct Procurement', 'Single Source', 'single sourcing', 'direct sourcing'],
    explanation:
      'A method where the buyer negotiates with one supplier instead of running an open competition. The PPDPA limits when this may be used.',
  },
  {
    term: 'RFQ',
    category: 'Process',
    aliases: ['Request for Quotation', 'Request for Quotations'],
    explanation:
      'Request for Quotation — a simplified procurement process where suppliers submit priced quotes, usually for lower-value or clearly specified purchases.',
  },
  {
    term: 'RFP',
    category: 'Process',
    aliases: ['Request for Proposal', 'Request for Proposals'],
    explanation:
      'Request for Proposal — common for consultancy and technical assignments. Suppliers submit a technical proposal and often a separate financial proposal.',
  },
  {
    term: 'EOI',
    category: 'Process',
    aliases: ['Expression of Interest', 'Expressions of Interest'],
    explanation:
      'Expression of Interest — an initial screening stage where a firm shows capability and interest. Shortlisted firms may later receive the full request for proposals.',
  },
  {
    term: 'Class of Procurement',
    category: 'Process',
    aliases: ['procurement class'],
    explanation:
      'What is being bought: Goods, Works, Non-Consultancy Services or Consultancy Services. The class affects which documents, rules and SPOC thresholds apply.',
  },
  {
    term: 'Lot',
    category: 'Process',
    aliases: ['lots', 'lot type', 'single lot', 'multi-lot'],
    explanation:
      'A separately priced part of a tender. A multi-lot tender may allow you to bid for one lot, several lots or all lots — follow the tender instructions exactly.',
  },
  {
    term: 'Framework Agreement',
    category: 'Contract',
    aliases: ['FA', 'call-off contract'],
    explanation:
      'A standing arrangement with one or more suppliers for repeat purchases over a period. Individual orders are usually made through “call-off” contracts.',
  },
  {
    term: 'Addendum',
    category: 'Process',
    aliases: ['addenda', 'clarification notice'],
    explanation:
      'An official correction or clarification published after the tender goes live — for example a new deadline or revised specification. It becomes part of the tender requirements.',
  },
  {
    term: 'Award Notice',
    category: 'Process',
    aliases: ['notice of award', 'award notification'],
    explanation:
      'The public notice showing who the buyer intends to award or has awarded the contract to. It gives unsuccessful bidders visibility and a chance to challenge where allowed.',
  },
  {
    term: 'Standstill Period',
    category: 'Process',
    aliases: ['standstill'],
    explanation:
      'The pause between publishing an award decision and signing the contract, allowing bidders time to challenge the decision. In Zimbabwe this is commonly 14 days unless an exception applies.',
  },
  {
    term: 'Required Supplier Categories',
    category: 'Process',
    aliases: ['Supplier Categories', 'supplier category', 'PRAZ category'],
    explanation:
      'The PRAZ registration category or categories a supplier must hold to qualify for the tender. Check that your PRAZ certificate covers the listed category.',
  },
  {
    term: 'Approved Budget',
    category: 'Contract',
    aliases: ['Approved Budget of the Contract', 'contract value'],
    explanation:
      'The budget the procuring entity has approved for the contract, when published. Use it as a pricing signal, but still price your costs accurately.',
  },
  {
    term: 'Funding Source',
    category: 'Contract',
    aliases: ['source of funds'],
    explanation:
      'Where the money for the contract comes from — for example government budget, internally generated funds, donor funding or agency funds.',
  },
  {
    term: 'Delivery Period',
    category: 'Contract',
    aliases: ['delivery timeline', 'contract period'],
    explanation:
      'How long the supplier has to deliver the goods, complete the works or provide the services after award or contract signature.',
  },
  {
    term: 'UNSPSC',
    category: 'Documents',
    aliases: ['United Nations Standard Products and Services Code'],
    explanation:
      'United Nations Standard Products and Services Code — an international catalogue code used to classify each line item. You do not need to memorise it; it helps standardise what is being bought.',
  },
  {
    term: 'UoM',
    category: 'Documents',
    aliases: ['Unit of Measure', 'unit of measurement'],
    explanation:
      'Unit of Measure — the quantity unit used for a line item, such as each, unit, litre, metre, kilogram or lot.',
  },
  {
    term: 'SBD',
    category: 'Documents',
    aliases: ['Standard Bidding Document', 'standard bidding documents'],
    explanation:
      'Standard Bidding Document — the official tender template containing the instructions, specifications, forms, evaluation criteria and contract conditions.',
  },
  {
    term: 'ITB',
    category: 'Documents',
    aliases: ['Invitation to Bid', 'Instructions to Bidders'],
    explanation:
      'Invitation/Instructions to Bidders — the tender notice or instructions section telling suppliers how to prepare, submit and format their bids.',
  },
  {
    term: 'BoQ',
    category: 'Documents',
    aliases: ['Bill of Quantities', 'Bill of Quantity'],
    explanation:
      'Bill of Quantities — a priced schedule listing measured quantities of work or items, common in construction and works tenders.',
  },
  {
    term: 'BoM',
    category: 'Documents',
    aliases: ['Bill of Materials'],
    explanation:
      'Bill of Materials — a structured list of materials, components and quantities needed to price or deliver a product or job.',
  },
  {
    term: 'ITF 263',
    category: 'Compliance',
    aliases: ['ITF263', 'Tax Clearance', 'Tax Clearance Certificate'],
    explanation:
      'The Tax Clearance Certificate issued by ZIMRA showing your company\'s tax affairs are in order. It must normally be valid on the tender closing date.',
  },
  {
    term: 'NSSA',
    category: 'Compliance',
    aliases: ['National Social Security Authority', 'NSSA clearance'],
    explanation:
      'National Social Security Authority. Tenders often require a valid NSSA clearance certificate proving employee social-security contributions are current.',
  },
  {
    term: 'ZIMRA',
    category: 'Compliance',
    aliases: ['Zimbabwe Revenue Authority'],
    explanation:
      'Zimbabwe Revenue Authority — the tax authority that issues tax clearance certificates such as ITF 263 and administers VAT registration.',
  },
  {
    term: 'VAT',
    category: 'Compliance',
    aliases: ['Value Added Tax', 'VAT registered'],
    explanation:
      'Value Added Tax. Only charge VAT if your company is registered for VAT, and make clear whether your bid prices are VAT-inclusive or VAT-exclusive.',
  },
  {
    term: 'CR14',
    category: 'Compliance',
    aliases: ['CR 14'],
    explanation:
      'A Zimbabwe company-registry return listing the company\'s directors. Tenders often ask for it as proof of company ownership and authorised signatories.',
  },
  {
    term: 'CR6',
    category: 'Compliance',
    aliases: ['CR 6'],
    explanation:
      'A Zimbabwe company-registry return showing the company\'s registered address. It is often requested together with CR14 and the certificate of incorporation.',
  },
  {
    term: 'PRAZ Registration Certificate',
    category: 'Compliance',
    aliases: ['supplier registration certificate', 'PRAZ certificate'],
    explanation:
      'The certificate issued after registering as a supplier with PRAZ. It confirms your approved supplier categories and is usually mandatory for eGP bids.',
  },
  {
    term: 'GoZ',
    category: 'Compliance',
    aliases: ['Government of Zimbabwe'],
    explanation:
      'Government of Zimbabwe — often shown as the funding source or contracting party in public procurement documents.',
  },
  {
    term: 'ZWG',
    category: 'Fees & guarantees',
    aliases: ['Zimbabwe Gold', 'ZiG'],
    explanation:
      'Zimbabwe Gold, Zimbabwe\'s local currency code. Some fees may be payable in ZWG at the applicable exchange rate even when quoted in US dollars.',
  },
]

// Keywords used to detect which glossary terms apply to a given tender.
const GLOSSARY_MATCH: Record<string, string[]> = {
  eGP: ['egp', 'electronic government procurement', 'e-gp'],
  PRAZ: ['praz', 'procurement regulatory authority'],
  PPDPA: ['ppdpa', 'public procurement and disposal'],
  'SPOC Fee': ['spoc', 'special procurement oversight'],
  'Bid Form Fee': ['bid form fee', 'bid document fee', 'tender document fee'],
  'Establishment Fee': ['establishment fee', 'establishment amount', 'bid establishment'],
  'Bid Security / Bid Bond': ['bid security', 'bid bond', 'surety'],
  'Contract Administration Fee': ['contract administration fee', 'contract admin fee'],
  'Performance Security': ['performance security', 'performance bond', 'performance guarantee'],
  'Procuring Entity': ['procuring entity'],
  'Tender Reference Number': ['tender reference', 'procurement reference', 'reference number', 'control number', 'tender number'],
  'Bid Validity Period': ['bid validity'],
  'Procurement Method': ['procurement method'],
  'Competitive Bidding Method': ['competitive bidding', 'open tender', 'open bidding'],
  'Restricted Bidding': ['restricted bidding', 'selective bidding', 'restricted tender'],
  'Direct Procurement Method': ['direct procurement', 'single source', 'direct sourcing'],
  RFQ: ['rfq', 'request for quotation'],
  RFP: ['rfp', 'request for proposal'],
  EOI: ['eoi', 'expression of interest'],
  'Class of Procurement': ['class of procurement', 'goods', 'works', 'services', 'consultancy'],
  Lot: ['lot', 'lots'],
  'Framework Agreement': ['framework agreement', 'call-off'],
  Addendum: ['addendum', 'addenda'],
  'Award Notice': ['award notice', 'notice of award'],
  'Standstill Period': ['standstill'],
  'Required Supplier Categories': ['supplier categories', 'supplier category', 'praz category'],
  'Approved Budget': ['approved budget', 'contract value'],
  'Funding Source': ['funding source', 'source of funds'],
  'Delivery Period': ['delivery period'],
  UNSPSC: ['unspsc'],
  UoM: ['uom', 'unit of measure'],
  SBD: ['sbd', 'standard bidding document'],
  ITB: ['itb', 'invitation to bid', 'instructions to bidders'],
  BoQ: ['boq', 'bill of quantities', 'bill of quantity'],
  BoM: ['bom', 'bill of materials'],
  'ITF 263': ['itf 263', 'itf263', 'tax clearance'],
  NSSA: ['nssa'],
  ZIMRA: ['zimra', 'zimbabwe revenue authority'],
  VAT: ['vat', 'value added tax'],
  CR14: ['cr14', 'cr 14'],
  CR6: ['cr6', 'cr 6'],
  'PRAZ Registration Certificate': ['praz registration', 'supplier registration certificate', 'praz certificate'],
  GoZ: ['goz', 'government of zimbabwe'],
  ZWG: ['zwg', 'zig', 'zimbabwe gold'],
}

const normalizeTerm = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, ' ').trim()

const termAliases = (entry: GlossaryEntry) => [entry.term, ...(entry.aliases ?? [])]

export function glossaryEntryFor(label: string): GlossaryEntry | undefined {
  const wanted = normalizeTerm(label)
  return TENDER_GLOSSARY.find((entry) => termAliases(entry).some((alias) => normalizeTerm(alias) === wanted))
}

export function glossarySlug(term: string): string {
  return term.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

export function glossarySearchText(entry: GlossaryEntry): string {
  return [entry.term, entry.category, entry.explanation, entry.example ?? '', ...termAliases(entry), ...(GLOSSARY_MATCH[entry.term] ?? [])].join(' ')
}

export const GLOSSARY_PATTERN = (() => {
  const aliases = [...new Set(TENDER_GLOSSARY.flatMap(termAliases))]
    .sort((a, b) => b.length - a.length)
    .map((alias) => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(`\\b(${aliases.join('|')})\\b`, 'gi')
})()

const wordRe = (k: string) =>
  new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')

// Glossary entries that are actually relevant to this tender's content/fields.
export function glossaryForTender(t: TenderDetail): GlossaryEntry[] {
  const hay = [
    t.title,
    t.projectName,
    t.description,
    t.procurementMethod,
    t.classOfProcurement,
    t.requiredSupplierCategories,
    t.procurementRules,
    t.controlNumber,
    t.procuringEntity,
    t.lotType,
    t.fundingSource,
    t.deliveryPeriod,
    // Force-match terms implied by populated fields:
    'egp praz ppdpa procuring entity tender reference number procurement method class of procurement required supplier categories funding source delivery period',
    t.spocFee && t.spocFee !== '0' ? 'spoc fee' : '',
    t.bidFormFee ? 'bid form fee' : '',
    t.addendums && t.addendums !== '0' ? 'addendum' : '',
    t.bidValidityDays ? 'bid validity' : '',
    t.approvedBudget ? 'approved budget' : '',
    t.award ? 'award notice standstill' : '',
    t.lineItems.some((li) => li.unspsc) ? 'unspsc' : '',
    t.lineItems.some((li) => li.unitOfMeasure) ? 'unit of measure' : '',
    t.lineItems.length > 0 || t.lotType ? 'lot' : '',
    'tax clearance nssa praz registration certificate',
  ].join(' ')
  return TENDER_GLOSSARY.filter((g) =>
    (GLOSSARY_MATCH[g.term] ?? [g.term.toLowerCase()]).some((k) => wordRe(k).test(hay)),
  )
}
