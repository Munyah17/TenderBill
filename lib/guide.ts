import type { TenderDetail } from './types'

export { glossaryForTender } from './glossary'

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
      ...(t.approvedBudget
        ? [{ label: 'How much is it worth?', text: `The approved budget for this contract is ${t.approvedBudget}.` }]
        : []),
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
