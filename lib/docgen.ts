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
  const items: ChecklistItem[] = [
    { id: 'reg', label: 'Certificate of Incorporation & company registration documents (CR14, CR6)', required: true, checked: false, hint: 'Attach a scanned copy of the papers you received when you registered your company at the Companies Registry.' },
    { id: 'tax', label: 'Valid Tax Clearance Certificate (ITF 263)', required: true, checked: false, hint: 'Get this from ZIMRA (e-services portal or a ZIMRA office). It must still be valid on the closing date — attach a copy.' },
    { id: 'praz', label: `PRAZ registration certificate${tender.requiredSupplierCategories ? ` — category: ${tender.requiredSupplierCategories}` : ''}`, required: true, checked: false, hint: 'Attach the certificate PRAZ gave you when you registered as a supplier, in the category this tender asks for.' },
    { id: 'spoc', label: `Proof of SPOC fee payment${tender.spocFee && tender.spocFee !== '0' ? ` (US$${tender.spocFee})` : ''}`, required: Boolean(tender.spocFee && tender.spocFee !== '0'), checked: false, hint: 'The SPOC administration/review fee is paid to PRAZ for tenders subject to Special Procurement Oversight Committee scrutiny — attach the eGP receipt or payment confirmation.' },
    { id: 'bidform', label: `Bid form / tender document fee${tender.bidFormFee && tender.bidFormFee !== '0' ? ` (US$${tender.bidFormFee})` : ' — free for this tender'}`, required: Boolean(tender.bidFormFee && tender.bidFormFee !== '0'), checked: false, hint: 'The fee the buyer charges for the tender document — attach proof of payment if one is required.' },
    { id: 'bidsec', label: 'Bid security / bid bond (if required in tender document)', required: false, checked: false, hint: 'Check the tender document — usually a bank guarantee or insurance bond. Attach the original scanned copy.' },
    { id: 'nsssa', label: 'Valid NSSA clearance certificate', required: true, checked: false, hint: 'Proves your employee NSSA contributions are up to date — request it from NSSA and attach a copy.' },
    { id: 'vat', label: 'VAT registration certificate', required: false, checked: false, hint: 'Only needed if your company is registered for VAT — attach the ZIMRA VAT certificate.' },
    { id: 'profile', label: 'Company profile with at least 3 traceable references of similar work', required: true, checked: false, hint: 'A short document about your company plus names, phone numbers and contracts of 3 past customers the buyer can call.' },
    { id: 'letter', label: 'Signed bid submission letter (01-Bid-Submission-Letter.doc)', required: true, checked: false, hint: 'Generated in Step 4 — open it in Word, sign it, stamp it, then upload it to eGP.' },
    { id: 'pricing', label: 'Completed & signed pricing schedule (03-Pricing-Schedule.doc)', required: true, checked: false, hint: 'Generated in Step 4 — make sure every item has a price, then sign and upload it.' },
    { id: 'specs', label: 'Technical specification compliance sheet — point-by-point response to tender specs', required: true, checked: false, hint: 'Use 04-Technical-Compliance.doc — copy each requirement from the tender document and state "Comply" or explain your offer.' },
    { id: 'validity', label: `Bid validity declaration (${tender.bidValidityDays || '90'} days from closing date)`, required: true, checked: false, hint: 'A signed statement that your prices stay fixed for the stated period — included in 06-Bidder-Declaration.doc.' },
    { id: 'conflict', label: 'Declaration of no conflict of interest / eligibility', required: true, checked: false, hint: 'A signed statement that you have no link to the buyer\'s staff and are allowed to bid — included in 06-Bidder-Declaration.doc.' },
    { id: 'delivery', label: `Delivery plan within required period (${tender.deliveryPeriod || 'per tender document'})`, required: true, checked: false, hint: 'Use 05-Delivery-Plan.doc — edit the milestones so they stay within the required delivery period.' },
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

const esc = (s: string | undefined | null) =>
  (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export interface DocData {
  tender: TenderDetail
  company: CompanyProfile
  prices: PriceRow[]
  currency: string
  vatRate: number
  includeVat: boolean
  checklist: ChecklistItem[]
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

  <h2>A. Bid Submission Letter</h2>
  <p>To: The Accounting Officer,<br><b>${esc(t.procuringEntity)}</b>${t.entityAddress ? `<br>${esc(t.entityAddress)}` : ''}</p>
  <p><b>RE: BID SUBMISSION — ${esc(t.controlNumber)}${t.controlNumber && t.title ? ' — ' : ''}${esc(t.title)}</b></p>
  <p>We, ${esc(c.name) || '[Company Name — edit in Word]'}, hereby submit our bid for the above-referenced tender published on the
  Zimbabwe electronic Government Procurement (eGP) System. We confirm that:</p>
  <ul>
    <li>This bid remains valid for <b>${esc(t.bidValidityDays) || '90'} days</b> from the closing date of ${esc(t.closingDate)}.</li>
    <li>We are registered on the eGP portal and hold valid PRAZ registration in the required supplier category${t.requiredSupplierCategories ? ` (${esc(t.requiredSupplierCategories)})` : ''}.</li>
    <li>We shall deliver/execute within <b>${esc(t.deliveryPeriod) || 'the period stated in the tender document'}</b>${t.deliveryLocation ? ` at ${esc(t.deliveryLocation)}` : ''}.</li>
    <li>Our pricing is in ${esc(d.currency)} and is ${d.includeVat ? `inclusive of VAT at ${d.vatRate}%` : 'exclusive of VAT'}.</li>
    <li>We have no conflict of interest in relation to this procurement and meet all eligibility requirements of the PPDPA Act [Chapter 22:23].</li>
  </ul>
  <p>Yours faithfully,</p>
  <p style="margin-top:24pt">_______________________________<br>
  <b>${esc(c.signatory) || esc(c.contactPerson) || '[Signatory Name — edit in Word]'}</b>${c.signatoryTitle ? `, ${esc(c.signatoryTitle)}` : ''}<br>
  ${esc(c.name) || '[Company Name — edit in Word]'} · ${esc(c.phone) || '[Phone]'}</p>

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

  <h2>D. Compliance Document Checklist</h2>
  <p class="muted">Attach the following with your eGP submission. Required items must all be present.</p>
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
