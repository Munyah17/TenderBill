import type { CompanyProfile } from './client'
import type { TenderDetail } from './types'

export interface PriceRow {
  itemNo: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
}

export interface ChecklistItem {
  id: string
  label: string
  hint?: string
  required: boolean
  checked: boolean
}

export function buildChecklist(tender: TenderDetail): ChecklistItem[] {
  const cls = (tender.classOfProcurement || '').toLowerCase()
  const method = (tender.procurementMethod || '').toLowerCase()
  // Quotation-method tenders almost always prescribe a Bid-Securing Declaration
  // instead of a bond; open/competitive bidding more often asks for a security.
  const isQuotationMethod = method.includes('quotation')
  const items: ChecklistItem[] = [
    { id: 'reg', label: 'Certificate of Incorporation & company registration documents (CR14, CR6)', required: true, checked: false, hint: 'Attach a scanned copy of the papers you received when you registered your company at the Companies Registry.' },
    { id: 'tax', label: 'Valid Tax Clearance Certificate (ITF 263)', required: true, checked: false, hint: 'Get this from ZIMRA (e-services portal or a ZIMRA office). It must still be valid on the closing date — attach a copy.' },
    { id: 'praz', label: `PRAZ registration certificate${tender.requiredSupplierCategories ? ` — category: ${tender.requiredSupplierCategories}` : ''}`, required: true, checked: false, hint: 'Attach the certificate PRAZ gave you when you registered as a supplier, in the category this tender asks for.' },
    { id: 'spoc', label: `Proof of SPOC fee payment${tender.spocFee && tender.spocFee !== '0' ? ` (US$${tender.spocFee})` : ''}`, required: Boolean(tender.spocFee && tender.spocFee !== '0'), checked: false, hint: 'The SPOC administration/review fee is paid to PRAZ for tenders subject to Special Procurement Oversight Committee scrutiny — attach the eGP receipt or payment confirmation.' },
    { id: 'bidform', label: `Bid form / tender document fee${tender.bidFormFee && tender.bidFormFee !== '0' ? ` (US$${tender.bidFormFee})` : ' — free for this tender'}`, required: Boolean(tender.bidFormFee && tender.bidFormFee !== '0'), checked: false, hint: 'The fee the buyer charges for the tender document — attach proof of payment if one is required.' },
    { id: 'bidsec', label: isQuotationMethod ? 'Signed Bid-Securing Declaration (11-Bid-Securing-Declaration.doc)' : 'Bid security / bond OR Bid-Securing Declaration (as stated in the tender document)', required: isQuotationMethod, checked: false, hint: isQuotationMethod ? 'Request-for-quotation tenders nearly always require this signed declaration instead of a bond — sign and submit it or the bid is non-responsive.' : 'Check the tender document — if it prescribes a Bid-Securing Declaration use 11-Bid-Securing-Declaration.doc; if it requires a security/bond, attach the original in the prescribed format.' },
    { id: 'nsssa', label: 'Valid NSSA clearance certificate', required: true, checked: false, hint: 'Proves your employee NSSA contributions are up to date — request it from NSSA and attach a copy.' },
    { id: 'vat', label: 'VAT registration certificate', required: false, checked: false, hint: 'Only needed if your company is registered for VAT — attach the ZIMRA VAT certificate.' },
    { id: 'profile', label: 'Company profile with at least 3 traceable references of similar work', required: true, checked: false, hint: 'A short document about your company plus names, phone numbers and contracts of 3 past customers the buyer can call.' },
    { id: 'letter', label: 'Signed Bid Submission Sheet (01-Bid-Submission-Sheet.doc)', required: true, checked: false, hint: 'Generated in Step 4 — the standard PRAZ form. Sign, stamp and submit it as the first page of your bid.' },
    { id: 'pricing', label: 'Completed & signed pricing schedule (03-Pricing-Schedule.doc)', required: true, checked: false, hint: 'Generated in Step 4 — make sure every item has a price, then sign and upload it.' },
    { id: 'specs', label: 'Technical specification compliance sheet — point-by-point response to tender specs', required: true, checked: false, hint: 'Use 04-Technical-Compliance.doc — copy each requirement from the tender document and state "Comply" or explain your offer.' },
    { id: 'validity', label: `Bid validity declaration (${tender.bidValidityDays || '90'} days from closing date)`, required: true, checked: false, hint: 'A signed statement that your prices stay fixed for the stated period — included in 06-Bidder-Declaration.doc.' },
    { id: 'conflict', label: 'Declaration of no conflict of interest / eligibility', required: true, checked: false, hint: 'A signed statement that you have no link to the buyer\'s staff and are allowed to bid — included in 06-Bidder-Declaration.doc.' },
    { id: 'delivery', label: `Delivery plan within required period (${tender.deliveryPeriod || 'per tender document'})`, required: true, checked: false, hint: 'Use 05-Delivery-Plan.doc — edit the milestones so they stay within the required delivery period.' },
    { id: 'ownership', label: 'Directors & beneficial ownership declaration', required: true, checked: false, hint: 'Use 09-Beneficial-Ownership-Declaration.doc — ownership disclosure is required under the 2018 Procurement Regulations.' },
    { id: 'litigation', label: 'Litigation & non-performance history (last 5 years)', required: true, checked: false, hint: 'Use 10-Litigation-History.doc — list disputes or tick the "none" statement.' },
    { id: 'signatory', label: 'Signatory authorisation / power of attorney (if signer is not a director)', required: false, checked: false, hint: 'Use 08-Signatory-Authorisation.doc — the directors authorise the person signing the bid.' },
    { id: 'jv', label: 'Joint venture agreement (only if bidding as a JV)', required: false, checked: false, hint: 'Select "Joint Venture" as your response type on eGP and attach the signed JV agreement between partners.' },
  ]
  if (cls.includes('good')) {
    items.push(
      { id: 'brochure', label: 'Product brochures / datasheets for offered items', required: true, checked: false, hint: 'Attach the manufacturer datasheet or brochure for each product you are offering.' },
      { id: 'warranty', label: 'Manufacturer warranty & after-sales support statement', required: true, checked: false, hint: 'A short signed statement confirming the warranty period and how buyers get support/repairs.' },
      { id: 'auth', label: 'Manufacturer / distributor authorisation letter', required: false, checked: false, hint: 'Only needed if you are not the manufacturer — a letter from them authorising you to sell the product.' },
    )
  }
  if (cls.includes('work')) {
    items.push(
      { id: 'method', label: 'Method statement & work programme', required: true, checked: false, hint: 'A simple plan showing how you will do the work and a timeline of the main activities.' },
      { id: 'equip', label: 'Schedule of equipment & key personnel', required: true, checked: false, hint: 'A list of the machines/tools you will use and the names & roles of your key staff.' },
    )
  }
  if (cls.includes('service') || cls.includes('consult')) {
    items.push(
      { id: 'cv', label: 'CVs of key personnel & methodology / technical approach', required: true, checked: false, hint: 'Attach CVs of the people who will do the work plus a short description of how you will deliver the service.' },
    )
  }
  return items
}

// Maps phrases from a tender's own required-documents list onto our built-in
// checklist items so they get flagged "required by this tender" instead of
// duplicated. Anything unmatched is appended verbatim as a required item.
const REQUIREMENT_MATCHERS: [RegExp, string][] = [
  [/bid submission sheet|bid form/i, 'letter'],
  [/statement of requirements|price schedule|priced schedule|boq|bill of quantities/i, 'pricing'],
  [/bid.?securing declaration|bid security|bid bond/i, 'bidsec'],
  [/tax clearance|itf ?263|zimra/i, 'tax'],
  [/nssa/i, 'nsssa'],
  [/supplier registration|praz|procurement regulatory/i, 'praz'],
  [/certificate of incorporation|cr ?14|cr ?6|cr ?5|registration document|re-?registration/i, 'reg'],
  [/company profile|profile/i, 'profile'],
  [/bid validity|validity period/i, 'validity'],
  [/eligibility|section 28|conflict of interest/i, 'conflict'],
  [/delivery|completion period|work programme|method statement/i, 'delivery'],
  [/beneficial owner|ownership/i, 'ownership'],
  [/litigation|non-performance|dispute/i, 'litigation'],
  [/power of attorney|authoris|authoriz|signatory/i, 'signatory'],
  [/joint venture|jv|consortium/i, 'jv'],
  [/reference/i, 'profile'],
  [/brochure|datasheet|catalogue/i, 'brochure'],
  [/warranty|after.?sales/i, 'warranty'],
  [/manufacturer|distributor/i, 'auth'],
  [/equipment|machinery|plant/i, 'equip'],
  [/cv|curriculum|personnel|methodology|technical approach/i, 'cv'],
]

export function mergeTenderRequirements(
  items: ChecklistItem[],
  requirements: string[],
): ChecklistItem[] {
  const merged = items.map((i) => ({ ...i }))
  const verbatim = new Map<string, string[]>()
  let extra = 0
  for (const raw of requirements) {
    const text = raw.trim()
    if (!text) continue
    const match = REQUIREMENT_MATCHERS.find(([re, id]) => re.test(text) && merged.some((m) => m.id === id))
    if (match) {
      const item = merged.find((m) => m.id === match[1])!
      item.required = true
      const list = verbatim.get(item.id) ?? []
      list.push(text.length > 300 ? `${text.slice(0, 297)}…` : text)
      verbatim.set(item.id, list)
    } else {
      merged.push({
        id: `tender-req-${++extra}`,
        label: text,
        required: true,
        checked: false,
        hint: 'Listed in this tender\u2019s own bidding document — prepare and attach it as instructed.',
      })
    }
  }
  // Keep the tender's own wording visible on matched items — specifics like
  // "minimum three reference letters" or a named PRAZ category are exactly what
  // evaluators check, and the generic label can lose them.
  for (const [id, texts] of verbatim) {
    const item = merged.find((m) => m.id === id)
    if (!item) continue
    const quoted = texts.map((t) => `\u201C${t}\u201D`).join(' + ')
    item.hint = `This tender\u2019s document asks for: ${quoted}${item.hint ? ` \u2014 ${item.hint}` : ''}`
  }
  return merged
}

const esc = (s: string | undefined | null) =>
  (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// Structured particulars lifted from the tender's own bidding document — what
// makes generated documents compliant rather than generic. Populated when the
// bidder uploads the SBD on the prepare page (or when eGP exposes the doc).
export interface BidFacts {
  bidValidityDays?: number
  deliveryDays?: number
  currency?: string
  prazCategory?: string
  paymentTermsNote?: string
  copiesNote?: string
  submissionChannel?: string
  disqualifiers: string[]
  evaluationCriteria: string[]
  specItems: { itemNo: string; description: string; quantity: number }[]
}

export interface DocData {
  tender: TenderDetail
  company: CompanyProfile
  prices: PriceRow[]
  currency: string
  vatRate: number
  includeVat: boolean
  checklist: ChecklistItem[]
  facts?: BidFacts
}

export function computeTotals(d: DocData) {
  const sub = d.prices.reduce((s, r) => s + r.quantity * r.unitPrice, 0)
  const vat = d.includeVat ? sub * (d.vatRate / 100) : 0
  return { sub, vat, total: sub + vat }
}

// ---- Ask-before-submit validation ----
// errors block export; warnings are advisory. `step` is the wizard step index
// (0 = company details, 1 = pricing, 2 = documents checklist) to fix the issue.
export interface ValidationIssue {
  text: string
  step: number
}

export interface BidDocInput {
  tender: TenderDetail
  company: CompanyProfile
  prices: PriceRow[]
  checklist: ChecklistItem[]
  includeVat?: boolean
}

const CRITICAL_CHECKLIST_IDS = ['reg', 'tax', 'nsssa', 'praz', 'profile']

export function validateBidDocDetailed(d: BidDocInput): {
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
} {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const c = d.company
  const t = d.tender

  // ---- errors: block export ----
  if (!c.name.trim()) errors.push({ text: 'Your company / bidder name is missing.', step: 0 })
  if (!c.phone.trim()) errors.push({ text: 'Your company phone number is missing.', step: 0 })
  if (!c.signatory.trim())
    errors.push({ text: 'The authorised signatory (person who signs the bid) is missing.', step: 0 })
  d.prices.forEach((r, i) => {
    const label = r.description || `item ${r.itemNo || i + 1}`
    if (!(r.unitPrice > 0))
      errors.push({ text: `Please enter a price for item #${i + 1} (${label.slice(0, 60)}).`, step: 1 })
    if (!(r.quantity > 0))
      errors.push({ text: `Please enter a quantity above 0 for item #${i + 1} (${label.slice(0, 60)}).`, step: 1 })
  })
  if (d.prices.length === 0)
    errors.push({ text: 'There are no items to price — go back and check the tender line items.', step: 1 })
  if (!t.closingDate.trim())
    errors.push({
      text: 'The tender closing date is missing — confirm it on the eGP portal before generating your bid.',
      step: 3,
    })

  // ---- warnings: review before submitting ----
  if (!c.regNumber.trim())
    warnings.push({ text: 'Company registration number is empty — add it if you have it.', step: 0 })
  if (!c.taxNumber.trim())
    warnings.push({ text: 'Tax clearance (ITF 263) number is empty — it strengthens your bid.', step: 0 })
  if (!c.prazCategory.trim())
    warnings.push({ text: 'PRAZ category code(s) not filled in — check your PRAZ certificate.', step: 0 })

  const missingDocs = d.checklist.filter(
    (i) => i.required && !i.checked && CRITICAL_CHECKLIST_IDS.includes(i.id),
  )
  for (const i of missingDocs) {
    warnings.push({ text: `Not ticked as ready: "${i.label}". Make sure it is prepared and attached.`, step: 2 })
  }

  if (d.includeVat && !c.vatRegistered)
    warnings.push({
      text: 'You ticked "add VAT" but your company is not marked as VAT registered — only charge VAT if you are registered with ZIMRA.',
      step: 1,
    })
  if (d.includeVat === false && c.vatRegistered)
    warnings.push({
      text: 'Your company is VAT registered but VAT is turned off — you normally must charge VAT on your prices.',
      step: 1,
    })

  return { errors, warnings }
}

export function validateBidDoc(d: BidDocInput): { errors: string[]; warnings: string[] } {
  const { errors, warnings } = validateBidDocDetailed(d)
  return { errors: errors.map((e) => e.text), warnings: warnings.map((w) => w.text) }
}

export function buildDocumentHtml(d: DocData): string {
  const t = d.tender
  const c = d.company
  const { sub, vat, total } = computeTotals(d)
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const money = (n: number) => `${d.currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const priceRows = d.prices
    .map(
      (r) => `<tr>
        <td>${esc(r.itemNo)}</td><td>${esc(r.description)}</td>
        <td style="text-align:right">${r.quantity}</td><td>${esc(r.unit)}</td>
        <td style="text-align:right">${money(r.unitPrice)}</td>
        <td style="text-align:right">${money(r.quantity * r.unitPrice)}</td></tr>`,
    )
    .join('')

  const checkRows = d.checklist
    .map(
      (i) => `<tr><td style="width:18pt;text-align:center">${i.checked ? '☑' : '☐'}</td>
      <td>${esc(i.label)}${i.required ? '' : ' <span class="muted">(if applicable)</span>'}${i.hint ? `<br><span class="muted">${esc(i.hint)}</span>` : ''}</td></tr>`,
    )
    .join('')

  return `<div class="bid-doc" id="print-area">
  <table style="border:none;margin:0"><tr>
    <td style="border:none;padding:0">
      <h1>${esc(c.name) || '[Company Name — edit in Word]'}</h1>
      <p class="muted">${esc(c.address)}${c.city ? `, ${esc(c.city)}` : ''}<br>
      ${esc(c.phone)}${c.email ? ` · ${esc(c.email)}` : ''}</p>
    </td>
    <td style="border:none;padding:0;text-align:right;vertical-align:top">
      <p class="muted">${today}</p>
    </td>
  </tr></table>

  <h2>A. Bid Submission Sheet</h2>
  <table>
    <tr><th style="width:32%">Procurement Reference Number</th><td>${esc(t.controlNumber)}</td></tr>
    <tr><th>Subject of Procurement</th><td>${esc(t.title || t.projectName)}</td></tr>
    <tr><th>Procuring Entity</th><td>${esc(t.procuringEntity)}</td></tr>
    <tr><th>Name of Bidder</th><td>${esc(c.name) || '[Company Name — edit in Word]'}</td></tr>
    <tr><th>Date of Bid</th><td>${today}</td></tr>
  </table>
  <p>We offer to supply the items listed in the attached Statement of Requirements, at the prices indicated on the
  attached Price Schedule and in accordance with the terms and conditions stated in your Bidding Document
  referenced above.</p>
  <p>We confirm that we meet the eligibility criteria specified in Part 1: Bidding Procedures.</p>
  <p>We declare that we are not debarred from bidding and that the documents we submit are true and correct.</p>
  <p>The validity period of our bid is <b>${esc(t.bidValidityDays) || '90'} days</b> from the date of submission.</p>
  <p>We confirm that the prices quoted in the attached Price Schedule are fixed and firm for the duration of the
  validity period and will not be subject to revision, variation or adjustment.</p>
  <p><b>Bid Authorised by:</b></p>
  <table>
    <tr><td style="width:16%">Signature:</td><td style="width:34%">_______________________</td>
        <td style="width:12%">Name:</td><td>${esc(c.signatory) || esc(c.contactPerson) || '____________________'}</td></tr>
    <tr><td>Position:</td><td>${esc(c.signatoryTitle) || '____________________'}</td>
        <td>Date:</td><td>____________ (DD/MM/YY)</td></tr>
  </table>
  <p><b>Authorised for and on behalf of:</b></p>
  <table>
    <tr><td style="width:16%">Company:</td><td>${esc(c.name) || '____________________'}</td></tr>
    <tr><td>Address:</td><td>${esc(c.address)}${c.city ? `, ${esc(c.city)}` : ''}</td></tr>
    <tr><td>Phone:</td><td>${esc(c.phone)}</td></tr>
    <tr><td>Email:</td><td>${esc(c.email)}</td></tr>
  </table>

  <h2>B. Tender Summary</h2>
  <table>
    <tr><th style="width:32%">Tender Reference</th><td>${esc(t.controlNumber)} (eGP ID: ${esc(t.id)})</td></tr>
    <tr><th>Tender Title</th><td>${esc(t.title || t.projectName)}</td></tr>
    <tr><th>Procuring Entity</th><td>${esc(t.procuringEntity)}</td></tr>
    <tr><th>Procurement Method</th><td>${esc(t.procurementMethod)}</td></tr>
    <tr><th>Class of Procurement</th><td>${esc(t.classOfProcurement)}</td></tr>
    <tr><th>Lot Type</th><td>${esc(t.lotType)}</td></tr>
    <tr><th>Delivery/Project Location</th><td>${esc(t.deliveryLocation)}</td></tr>
    <tr><th>Delivery Period</th><td>${esc(t.deliveryPeriod)}</td></tr>
    <tr><th>Funding Source</th><td>${esc(t.fundingSource)}</td></tr>
    <tr><th>Closing Date</th><td><b>${esc(t.closingDate)}</b></td></tr>
    <tr><th>SPOC Fee Paid</th><td>${t.spocFee && t.spocFee !== '0' ? money(parseFloat(t.spocFee)) : 'N/A'}</td></tr>
  </table>

  <h2>C. Pricing Schedule</h2>
  <table>
    <tr><th style="width:6%">Item</th><th>Description</th><th style="width:9%">Qty</th><th style="width:9%">Unit</th>
    <th style="width:16%">Unit Price</th><th style="width:16%">Total</th></tr>
    ${priceRows}
    <tr><td colspan="5" style="text-align:right"><b>Subtotal</b></td><td style="text-align:right"><b>${money(sub)}</b></td></tr>
    ${d.includeVat ? `<tr><td colspan="5" style="text-align:right">VAT (${d.vatRate}%)</td><td style="text-align:right">${money(vat)}</td></tr>` : ''}
    <tr><td colspan="5" style="text-align:right"><b>GRAND TOTAL</b></td><td style="text-align:right"><b>${money(total)}</b></td></tr>
  </table>
  <p class="muted">Prices are in ${esc(d.currency)}, ${d.includeVat ? 'VAT inclusive' : 'VAT exclusive'}, and fixed for the bid validity period.</p>
  <p class="muted"><b>Envelope rule:</b> if this tender has separate technical and financial response sections on eGP,
  this pricing schedule (and this combined document) belongs in the <b>financial</b> section only — disclosing
  prices in the technical response can disqualify your bid.</p>

  <h2>D. Compliance Document Checklist</h2>
  <p class="muted">Attach the following with your eGP submission. Required items must all be present. Complete the
  official eligibility, technical and financial templates on the eGP portal — where the tender document prescribes
  a form or exact wording, the official version takes precedence over these drafts.</p>
  <table>${checkRows}</table>

  <h2>E. Bidder Declaration</h2>
  <p>I, the undersigned ${esc(c.signatory) || esc(c.contactPerson) || '____________________'}, in my capacity as
  ${esc(c.signatoryTitle) || '____________________'} of ${esc(c.name) || '____________________'}, declare that the
  information provided in this bid is true and correct; that the company is not insolvent, under judicial management,
  or debarred from participating in public procurement in Zimbabwe; and that we accept the conditions of tender
  ${esc(t.controlNumber)} as published on the eGP system.</p>
  <table style="border:none;margin-top:28pt"><tr>
    <td style="border:none">Signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>
</div>`
}

export function downloadAsDoc(html: string, filename: string) {
  const doc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${filename}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lexend:wght@100..900&display=swap">
<style>
body{font-family:Lexend,Arial,sans-serif;font-size:10.5pt}
h1{font-size:20pt;margin:0 0 4pt}
h2{font-size:13pt;margin:18pt 0 6pt;border-bottom:1.5pt solid #064e3b;padding-bottom:3pt;color:#064e3b}
table{width:100%;border-collapse:collapse;font-size:10pt;margin:6pt 0}
th,td{border:0.75pt solid #94a3b8;padding:4pt 6pt;text-align:left;vertical-align:top}
th{background:#ecfdf5}
.muted{color:#64748b}
</style></head><body>${html}</body></html>`
  const blob = new Blob(['\ufeff', doc], { type: 'application/msword' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
