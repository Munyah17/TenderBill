import type { TenderDetail } from './types'

// ---------------------------------------------------------------------------
// Plain-language glossary of eGP / PPDPA jargon for first-time bidders.
// ---------------------------------------------------------------------------

export interface GlossaryEntry {
  term: string
  explanation: string
}

export const TENDER_GLOSSARY: GlossaryEntry[] = [
  {
    term: 'eGP',
    explanation:
      'The electronic Government Procurement system (egp.praz.org.zw) — Zimbabwe\'s official website where government tenders are advertised and bids are submitted online.',
  },
  {
    term: 'PRAZ',
    explanation:
      'Procurement Regulatory Authority of Zimbabwe — the government body that regulates public procurement and runs the eGP portal. Suppliers must register with PRAZ to bid.',
  },
  {
    term: 'PPDPA',
    explanation:
      'Public Procurement and Disposal of Public Assets Act [Chapter 22:23] — the law that governs how Zimbabwean public entities buy goods, works and services.',
  },
  {
    term: 'SPOC Fee',
    explanation:
      'A fee paid to PRAZ (through the eGP portal) for each tender you want to bid on. SPOC stands for "System Procurement Online Charge". Pay it on eGP and keep the proof of payment.',
  },
  {
    term: 'Bid Form Fee',
    explanation:
      'A fee charged by the procuring entity for the tender document itself. Some tenders are free — check the tender details. Keep your proof of payment.',
  },
  {
    term: 'Bid Security / Bid Bond',
    explanation:
      'A financial guarantee (usually a bank guarantee or insurance bond) you submit with your bid. It assures the buyer you will not withdraw your bid or refuse the contract if you win. It is returned to losing bidders.',
  },
  {
    term: 'Procuring Entity',
    explanation:
      'The government ministry, department, council, parastatal or agency that is buying the goods, works or services — in other words, your customer.',
  },
  {
    term: 'Tender Reference Number',
    explanation:
      'The unique number the buyer gives this tender (e.g. "ZESA/ICT/12/2025"). Always quote it on your documents, emails and payments so your bid is matched correctly.',
  },
  {
    term: 'Bid Validity Period',
    explanation:
      'How long (in days from the closing date) your offered prices must stay fixed. If you win, you cannot change your price during this period.',
  },
  {
    term: 'UNSPSC',
    explanation:
      'United Nations Standard Products and Services Code — an international code that classifies each item being bought. It is just a catalogue number; you do not need to memorise it.',
  },
  {
    term: 'ITF 263 / Tax Clearance',
    explanation:
      'The Tax Clearance Certificate issued by ZIMRA proving your company\'s tax affairs are in order. It must be valid on the tender closing date. Apply for it on the ZIMRA e-services portal or at a ZIMRA office.',
  },
  {
    term: 'NSSA',
    explanation:
      'National Social Security Authority. Most tenders require a valid NSSA clearance certificate proving your company\'s employee contributions are up to date.',
  },
  {
    term: 'Lot',
    explanation:
      'When a tender is split into parts, each part is called a "lot". You may be allowed to bid for one lot, several lots, or all of them — check the tender document.',
  },
  {
    term: 'Addendum',
    explanation:
      'An official change or clarification the buyer publishes after the tender is advertised (e.g. a new closing date or corrected specification). Always check for addendums before you submit — they are legally part of the tender.',
  },
  {
    term: 'Procurement Method',
    explanation:
      'How the buyer is running the competition. "Open Tender" means anyone registered can bid. "Restricted / Selective" means only invited suppliers can bid. "Direct / Single Source" means the buyer negotiates with one supplier. Other methods include Competitive Bidding stages and Request for Quotations (RFQ).',
  },
  {
    term: 'Class of Procurement',
    explanation:
      'What kind of thing is being bought: "Goods" (physical items to supply), "Works" (construction/civil work), "Non-Consultancy Services" (e.g. cleaning, security, maintenance) or "Consultancy Services" (professional advice and studies).',
  },
]

// Keywords used to detect which glossary terms apply to a given tender.
const GLOSSARY_MATCH: Record<string, string[]> = {
  eGP: ['egp', 'electronic government procurement'],
  PRAZ: ['praz', 'procurement regulatory authority'],
  PPDPA: ['ppdpa', 'public procurement and disposal'],
  'SPOC Fee': ['spoc'],
  'Bid Form Fee': ['bid form fee', 'bid document fee', 'tender document fee'],
  'Bid Security / Bid Bond': ['bid security', 'bid bond', 'surety'],
  'Procuring Entity': ['procuring entity'],
  'Tender Reference Number': ['tender reference', 'reference number', 'control number'],
  'Bid Validity Period': ['bid validity'],
  UNSPSC: ['unspsc'],
  'ITF 263 / Tax Clearance': ['itf', 'tax clearance'],
  NSSA: ['nssa'],
  Lot: ['lot'],
  Addendum: ['addendum', 'addenda'],
  'Procurement Method': ['procurement method', 'open tender', 'restricted', 'direct', 'quotation'],
  'Class of Procurement': ['class of procurement', 'goods', 'works', 'services', 'consultancy'],
}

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
    // Force-match terms implied by populated fields:
    'egp praz ppdpa procuring entity tender reference number procurement method class of procurement',
    t.spocFee && t.spocFee !== '0' ? 'spoc fee' : '',
    t.bidFormFee ? 'bid form fee' : '',
    t.addendums && t.addendums !== '0' ? 'addendum' : '',
    t.bidValidityDays ? 'bid validity' : '',
    t.lineItems.some((li) => li.unspsc) ? 'unspsc' : '',
    t.lineItems.length > 0 || t.lotType ? 'lot' : '',
    'tax clearance nssa', // always required for Zimbabwe public tenders
  ].join(' ')
  return TENDER_GLOSSARY.filter((g) =>
    (GLOSSARY_MATCH[g.term] ?? [g.term.toLowerCase()]).some((k) => wordRe(k).test(hay)),
  )
}

// ---------------------------------------------------------------------------
// Plain-language summary of a tender
// ---------------------------------------------------------------------------

export interface PlainSummary {
  title: string
  bullets: { label: string; text: string }[]
}

const feeText = (fee: string | undefined | null, freeWord: string) =>
  fee && fee !== '0' ? `US$${fee}` : freeWord

export function plainSummary(t: TenderDetail): PlainSummary {
  const buyer = t.procuringEntity || 'A public entity in Zimbabwe'
  const what = (t.description || t.title || t.projectName || 'unspecified items').replace(/\s+/g, ' ').trim()

  const costBits: string[] = []
  costBits.push(`SPOC fee: ${feeText(t.spocFee, 'not stated')}`)
  costBits.push(`Bid form fee: ${feeText(t.bidFormFee, 'free')}`)
  const cost =
    t.spocFee || t.bidFormFee
      ? `To apply you pay ${costBits.join(' and ')}. Keep your proof(s) of payment.`
      : 'No fees are shown for this tender — confirm on the eGP portal whether a SPOC fee applies.'

  const typeBits = [t.classOfProcurement, t.procurementMethod].filter(Boolean)
  const type = typeBits.length
    ? `${typeBits.join(' · ')}${t.lotType ? ` · ${t.lotType}` : ''}`
    : 'Not stated — check the tender document on eGP.'

  return {
    title: what.length > 120 ? `${what.slice(0, 117)}…` : what,
    bullets: [
      {
        label: 'Who is buying?',
        text: t.entityAddress ? `${buyer} — ${t.entityAddress}` : buyer,
      },
      {
        label: 'What do they want?',
        text:
          t.lineItems.length > 0
            ? `${what} (${t.lineItems.length} line item${t.lineItems.length === 1 ? '' : 's'} — see the list below)`
            : what,
      },
      {
        label: 'When does it close?',
        text: t.closingDate
          ? `${t.closingDate}. Late bids are not accepted — submit at least a day early.`
          : 'Not stated — log in to eGP or contact the procuring entity to confirm the deadline.',
      },
      { label: 'What does it cost to apply?', text: cost },
      {
        label: 'How much is it worth?',
        text: t.approvedBudget
          ? `The approved budget for this contract is ${t.approvedBudget}.`
          : 'The buyer did not publish a budget for this tender.',
      },
      {
        label: 'Where do you deliver?',
        text: t.deliveryLocation || 'Not stated — check the tender document for the delivery address.',
      },
      { label: 'What type of contract is it?', text: type },
    ],
  }
}

// ---------------------------------------------------------------------------
// Step-by-step "how to apply" guide with tender-specific values
// ---------------------------------------------------------------------------

export interface ApplyStep {
  step: number
  title: string
  detail: string
  warn?: string
}

const WARN_UNCLEAR = 'Contact the procuring entity if any requirement is unclear.'

export function applySteps(t: TenderDetail): ApplyStep[] {
  const hasSpoc = Boolean(t.spocFee && t.spocFee !== '0')
  const hasBidFormFee = Boolean(t.bidFormFee && t.bidFormFee !== '0')
  const docCount = t.documents?.length ?? 0
  const closing = t.closingDate || 'the closing date shown on eGP'

  const steps: ApplyStep[] = [
    {
      step: 1,
      title: 'Register on the eGP portal',
      detail:
        'Create a supplier account at egp.praz.org.zw and complete your company profile. You cannot bid without a registered, active supplier account.',
      warn: !t.procuringEntity ? WARN_UNCLEAR : undefined,
    },
    {
      step: 2,
      title: 'Pay the participation fees',
      detail:
        (hasSpoc ? `Pay the SPOC fee of US$${t.spocFee} to PRAZ through the eGP portal. ` : 'Check on eGP whether a SPOC fee applies to this tender. ') +
        (hasBidFormFee
          ? `Also pay the bid form fee of US$${t.bidFormFee} as instructed in the tender document.`
          : 'The bid form fee appears to be free for this tender — confirm in the tender document.') +
        ' Keep all proof(s) of payment — you will attach them to your bid.',
    },
    {
      step: 3,
      title: 'Download the official tender documents',
      detail:
        docCount > 0
          ? `Download the ${docCount} attachment(s) listed on this page and read every requirement carefully, including the specifications and conditions of contract.`
          : 'Open the tender on egp.praz.org.zw while logged in as a supplier and download the full tender document (PDF). Read every requirement carefully.',
      warn: docCount === 0 ? 'Tender documents usually require a logged-in supplier account to download.' : undefined,
    },
    {
      step: 4,
      title: 'Gather your compliance documents',
      detail:
        'Prepare certified/scanned copies of: company registration (CR14, CR6), valid ITF 263 tax clearance, NSSA clearance, PRAZ supplier registration certificate' +
        (t.requiredSupplierCategories ? ` (${t.requiredSupplierCategories})` : '') +
        ', proof of fee payment, and any bid security the tender requires.',
    },
    {
      step: 5,
      title: 'Price the items',
      detail:
        t.lineItems.length > 0
          ? `Fill in the pricing schedule for all ${t.lineItems.length} line item${t.lineItems.length === 1 ? '' : 's'}. Use the "Prepare Bid" tool in this app to enter unit prices and get a ready-made pricing schedule.`
          : 'Fill in the pricing schedule in the tender document with a unit price for every item. You can use this app\'s "Prepare Bid" tool to build the schedule.',
      warn: t.lineItems.length === 0 ? 'No line items were found on the eGP page — get the pricing schedule from the tender document.' : undefined,
    },
    {
      step: 6,
      title: 'Prepare and sign the submission letter & declarations',
      detail:
        `Complete the bid submission letter, bid validity declaration (${t.bidValidityDays || '90'} days), and no-conflict-of-interest declaration. Sign, date and stamp each one. The "Prepare Bid" tool drafts these for you.`,
    },
    {
      step: 7,
      title: 'Submit on eGP before the deadline',
      detail: `Log in to egp.praz.org.zw, open tender ${t.controlNumber || t.id}, upload all your documents and submit before ${closing}. Submit early — the portal can be slow near deadlines.`,
      warn: !t.closingDate ? 'The closing date could not be read — confirm it on the eGP portal.' : undefined,
    },
    {
      step: 8,
      title: 'Track the award status',
      detail:
        'After the closing date, monitor the tender on eGP and watch your email. The buyer publishes evaluation results and may ask you for clarifications. If you win, sign the contract within the stated period.',
    },
  ]
  return steps
}
