import 'server-only'

import { BID_PACKAGE_MANIFEST } from './bid-package-manifest'
import type { DocData } from './docgen'
import { computeTotals } from './docgen'

export interface BidPackageFile {
  filename: string
  title: string
  description: string
  html: string
}

const esc = (s: string | number | undefined | null) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const filePart = (s: string) =>
  s.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'Bid'

const money = (d: DocData, n: number) =>
  `${d.currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

function letterhead(d: DocData, documentTitle: string) {
  const { company: c, tender: t } = d
  return `<table style="border:none;margin:0"><tr>
    <td style="border:none;padding:0">
      <h1>${esc(c.name) || '[Company Name — edit in Word]'}</h1>
      <p class="muted">${esc(c.address)}${c.city ? `, ${esc(c.city)}` : ''}<br>
      ${esc(c.phone)}${c.email ? ` · ${esc(c.email)}` : ''}</p>
      <p><b>${esc(documentTitle)}</b><br><span class="muted">${esc(t.controlNumber || t.id)} — ${esc(t.title || t.projectName)}</span></p>
    </td>
    <td style="border:none;padding:0;text-align:right;vertical-align:top"><p class="muted">${today()}</p></td>
  </tr></table>`
}

function standaloneDoc(d: DocData, title: string, body: string) {
  return `<div class="bid-doc">${letterhead(d, title)}<h2>${esc(title)}</h2>${body}</div>`
}

// Mirrors the prescribed PRAZ Standard Bidding Document "Bid Submission Sheet"
// used verbatim across Zimbabwe procuring entities — field order and
// declaration sentences follow the national template.
function submissionLetterBody(d: DocData) {
  const { tender: t, company: c } = d
  return `<p class="muted"><i>{Note to Bidders: Complete this form with all the requested details and submit it as the first
  page of your bid. Attach the completed Statement of Requirements and any other documents requested. Ensure that
  your bid is authorised in the signature block below — if it is not authorised, it may be rejected. If the bidder is
  a Joint Venture, the bid must be signed by an authorised representative of the JV so as to be legally binding on
  all members, as evidenced by a power of attorney signed by their legally authorised representatives. Mark as
  "CONFIDENTIAL" any information that is confidential to your business.}</i></p>
  <table>
    <tr><th style="width:32%">Procurement Reference Number</th><td>${esc(t.controlNumber)}</td></tr>
    <tr><th>Subject of Procurement</th><td>${esc(t.title || t.projectName)}</td></tr>
    <tr><th>Procuring Entity</th><td>${esc(t.procuringEntity)}</td></tr>
    <tr><th>Name of Bidder</th><td>${esc(c.name) || '____________________'}</td></tr>
    <tr><th>Bidder&rsquo;s Reference Number</th><td>____________________</td></tr>
    <tr><th>Date of Bid</th><td>${today()}</td></tr>
  </table>
  <p>We offer to supply the items listed in the attached Statement of Requirements, at the prices indicated on the
  attached Price Schedule and in accordance with the terms and conditions stated in your Bidding Document
  referenced above.</p>
  <p>We confirm that we meet the eligibility criteria specified in Part 1: Bidding Procedures.</p>
  <p>We declare that we are not debarred from bidding and that the documents we submit are true and correct.</p>
  <p>The validity period of our bid is <b>${esc(d.facts?.bidValidityDays ?? t.bidValidityDays) || '90'} days</b> from the date of submission.</p>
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
  </table>`
}

// Verbatim wording of the prescribed PRAZ "Bid-Securing Declaration" — required
// instead of a bid security/bond in most quotation-method tenders.
function bidSecuringDeclarationBody(d: DocData) {
  const { tender: t, company: c } = d
  return `<p class="muted"><i>{Complete this form only where the Bidding Procedures state that a Bid-Securing Declaration
  is a requirement of bidding. If the tender instead requires a bid security (bank guarantee or insurance bond), it
  must be issued in the format and wording prescribed in that tender's bidding document.}</i></p>
  <table>
    <tr><th style="width:32%">Procurement Reference Number</th><td>${esc(t.controlNumber)}</td></tr>
    <tr><th>Date</th><td>${today()}</td></tr>
    <tr><th>Bidder&rsquo;s Reference Number</th><td>____________________</td></tr>
  </table>
  <p>To: <b>${esc(t.procuringEntity)}</b></p>
  <p>We, the undersigned, declare that:</p>
  <p>We understand that, according to the terms and conditions of your bidding documents, bids must be supported by
  a Bid-Securing Declaration.</p>
  <p>We accept that we may be debarred from bidding for any contract with a Procuring Entity in Zimbabwe for a period
  of time to be determined by the Authority, if we are in breach of our obligation(s) under the bidding conditions,
  because:</p>
  <p>(a) we have withdrawn our Bid during the period of Bid validity; or<br>
  (b) having been notified of the acceptance of our Bid by the Procuring Entity during the period of bid validity,
  we fail or refuse to execute the Contract.</p>
  <p>We understand this Bid Securing Declaration will expire if we are not the successful Bidder, either when we
  receive your notification to us of the name of the successful Bidder, or twenty-eight days after the expiration
  of our Bid, whichever is the earlier.</p>
  <p class="muted"><i>{In case of a Joint Venture, the Bid-Securing Declaration must be in the name of all partners to the
  Joint Venture that submits the bid.}</i></p>
  <table style="margin-top:18pt">
    <tr><td style="width:16%">Signed:</td><td style="width:34%">_______________________</td>
        <td style="width:12%">Name:</td><td>${esc(c.signatory) || esc(c.contactPerson) || '____________________'}</td></tr>
    <tr><td>In capacity of:</td><td>${esc(c.signatoryTitle) || '____________________'}</td>
        <td>Date:</td><td>____________ (DD/MM/YY)</td></tr>
  </table>
  <p><b>Duly authorised for and on behalf of:</b></p>
  <table>
    <tr><td style="width:16%">Company:</td><td>${esc(c.name) || '____________________'}</td></tr>
    <tr><td>Address:</td><td>${esc(c.address)}${c.city ? `, ${esc(c.city)}` : ''}</td></tr>
  </table>
  <p class="muted">Corporate Seal (where appropriate)</p>`
}

function tenderSummaryBody(d: DocData) {
  const { tender: t } = d
  return `<table>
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
    <tr><th>SPOC Fee Paid</th><td>${t.spocFee && t.spocFee !== '0' ? money(d, parseFloat(t.spocFee)) : 'N/A'}</td></tr>
  </table>`
}

function pricingBody(d: DocData) {
  const { sub, vat, total } = computeTotals(d)
  // The extracted payment-terms note is the tender's framework, not the bidder's
  // offer — strip instructional sentences ("Failure to state … disqualified")
  // and only print it when it still reads like actual terms.
  const termsNote = (d.facts?.paymentTermsNote ?? '')
    .split(/(?<=[.])\s+/)
    .filter((s) => !/failure|disqualif|preference|bidders?\s+(?:must|should|are)|note that|deviation/i.test(s))
    .join(' ')
    .replace(/^\([a-z]\)\s*/i, '')
    .trim()
  const usableTerms = /advance payment|within\s+\d+\s+days|interbank|effected|net\s+\d+/i.test(termsNote)
  const rows = d.prices.map((r) => `<tr>
    <td>${esc(r.itemNo)}</td><td>${esc(r.description)}</td>
    <td style="text-align:right">${r.quantity}</td><td>${esc(r.unit)}</td>
    <td style="text-align:right">${money(d, r.unitPrice)}</td>
    <td style="text-align:right">${money(d, r.quantity * r.unitPrice)}</td></tr>`).join('')
  return `<table>
    <tr><th style="width:6%">Item</th><th>Description</th><th style="width:9%">Qty</th><th style="width:9%">Unit</th>
    <th style="width:16%">Unit Price</th><th style="width:16%">Total</th></tr>
    ${rows}
    <tr><td colspan="5" style="text-align:right"><b>Subtotal</b></td><td style="text-align:right"><b>${money(d, sub)}</b></td></tr>
    ${d.includeVat ? `<tr><td colspan="5" style="text-align:right">VAT (${d.vatRate}%)</td><td style="text-align:right">${money(d, vat)}</td></tr>` : ''}
    <tr><td colspan="5" style="text-align:right"><b>GRAND TOTAL</b></td><td style="text-align:right"><b>${money(d, total)}</b></td></tr>
  </table>
  <p class="muted">Prices are in ${esc(d.currency)}, ${d.includeVat ? 'VAT inclusive' : 'VAT exclusive'}, and fixed for the bid validity period.</p>
  ${usableTerms
    ? `<p><b>Payment terms:</b> ${esc(termsNote)} <span class="muted">[The tender's stated payment framework — adjust if your offer differs.]</span></p>`
    : `<p><b>Payment terms:</b> ____________________ <span class="muted">[State your payment terms — tenders commonly score or require them.]</span></p>`}
  <table style="border:none;margin-top:24pt"><tr>
    <td style="border:none">Authorised signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

function checklistBody(d: DocData) {
  const rows = d.checklist.map((i) => `<tr><td style="width:18pt;text-align:center">${i.checked ? '☑' : '☐'}</td>
    <td>${esc(i.label)}${i.required ? '' : ' <span class="muted">(if applicable)</span>'}${i.hint ? `<br><span class="muted">${esc(i.hint)}</span>` : ''}</td></tr>`).join('')
  return `<p class="muted">Attach the following with the eGP submission. Required items must all be present before upload.
  Complete the official eligibility, technical and financial templates on the eGP portal — where the tender document
  prescribes a form or exact wording, the official version takes precedence over these drafts.</p><table>${rows}</table>`
}

function declarationBody(d: DocData) {
  const { tender: t, company: c } = d
  return `<p>I, the undersigned ${esc(c.signatory) || esc(c.contactPerson) || '____________________'}, in my capacity as
  ${esc(c.signatoryTitle) || '____________________'} of ${esc(c.name) || '____________________'}, declare that:</p>
  <ul>
    <li>The information provided in this bid is true and correct.</li>
    <li>The company is not insolvent, under judicial management, or debarred from participating in public procurement in Zimbabwe.</li>
    <li>We have no conflict of interest involving the procuring entity or its staff.</li>
    <li>We accept the conditions of tender ${esc(t.controlNumber)} as published on the eGP system.</li>
    <li>Our bid remains valid for ${esc(d.facts?.bidValidityDays ?? t.bidValidityDays) || '90'} days from ${esc(t.closingDate)}.</li>
  </ul>
  <table style="border:none;margin-top:28pt"><tr>
    <td style="border:none">Signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

function technicalComplianceBody(d: DocData) {
  const specRows = d.facts?.specItems.filter((s) => s.quantity <= 0) ?? []
  const rows = specRows.length
    ? specRows.map((s) => `<tr>
      <td>${esc(s.itemNo)}</td>
      <td>${esc(s.description)}</td>
      <td>[Describe exactly what you are offering — brand, model, specification, standard]</td>
      <td>Comply / Deviation: ________</td></tr>`).join('')
    : d.tender.lineItems.length
      ? d.tender.lineItems.map((item, index) => `<tr>
        <td>${index + 1}</td>
        <td>${esc(item.lotDescription || item.lotName || 'Requirement')}<br><span class="muted">UNSPSC: ${esc(item.unspsc || '—')}</span></td>
        <td>[Describe exactly what you are offering — brand, model, specification, standard]</td>
        <td>Comply / Deviation: ________</td></tr>`).join('')
      : `<tr><td>1</td><td>[Copy each mandatory technical requirement from the tender document]</td><td>[Describe your offered response]</td><td>Comply / Deviation: ________</td></tr>`
  return `<p class="muted">Complete a response for every technical requirement in the official Standard Bidding Document. Do not leave a mandatory requirement unanswered.
  ${specRows.length ? 'The requirements column below is pre-filled verbatim from the tender document you uploaded — verify it against the original before submitting.' : ''}</p>
  <table><tr><th style="width:6%">#</th><th style="width:34%">Tender requirement</th><th>Offered response</th><th style="width:18%">Compliance</th></tr>${rows}</table>
  <p style="margin-top:18pt">Prepared by: _______________________ &nbsp;&nbsp; Signature: _______________________ &nbsp;&nbsp; Date: ____________</p>`
}

// The "how to win this tender" page — everything the SBD actually demands,
// scored and fatal, distilled from the uploaded bidding document. Internal
// working document: guidance for the bidder, NOT submitted to the buyer.
function bidStrategyBriefBody(d: DocData) {
  const f = d.facts
  if (!f) return ''
  const { tender: t } = d
  const terms: [string, string][] = [
    ['Bid validity', f.bidValidityDays ? `${f.bidValidityDays} days — MUST be stated` : ''],
    ['Delivery period', f.deliveryDays ? `within ${f.deliveryDays} days` : ''],
    ['Currency', f.currency ? `price in ${f.currency}` : ''],
    ['PRAZ category', f.prazCategory ?? ''],
    ['Payment terms', f.paymentTermsNote ?? ''],
    ['Copies', f.copiesNote ?? ''],
    ['Submission', f.submissionChannel ?? ''],
  ].filter(([, v]) => v) as [string, string][]
  const rows = (items: string[], style = '') =>
    `<ol>${items.map((s) => `<li style="${style}">${esc(s)}</li>`).join('')}</ol>`
  return `<p class="muted"><b>Internal working document — do not submit with the bid.</b> Distilled from the
  tender's own bidding document (${esc(t.controlNumber)}). Treat each item below as pass/fail until proven otherwise.</p>
  ${terms.length ? `<h3>Terms this tender sets</h3><table>${terms.map(([k, v]) => `<tr><th style="width:26%">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : ''}
  ${f.disqualifiers.length ? `<h3>Disqualification traps — the document says:</h3>${rows(f.disqualifiers, 'color:#b91c1c')}` : ''}
  ${f.evaluationCriteria.length ? `<h3>How the bid will be scored — the document's evaluation criteria:</h3>${rows(f.evaluationCriteria)}` : ''}
  <h3>What to do</h3>
  <ul>
    <li>Complete every eGP template exactly; upload these generated documents as supporting attachments.</li>
    <li>Answer every requirement in 04-Technical-Compliance.doc — an unanswered spec row can fail technical evaluation.</li>
    <li>State bid validity, payment terms and delivery period explicitly — silence on any of them is scored against you.</li>
    <li>Where the tender prescribes wording (submission sheet, securing declaration), use the generated forms verbatim.</li>
  </ul>`
}

function deliveryPlanBody(d: DocData) {
  const { tender: t } = d
  const requiredPeriod = t.deliveryPeriod || (d.facts?.deliveryDays ? `${d.facts.deliveryDays} days` : '')
  return `<table>
    <tr><th style="width:30%">Required delivery period</th><td>${esc(requiredPeriod) || 'As stated in the tender document'}</td></tr>
    <tr><th>Delivery location</th><td>${esc(t.deliveryLocation) || 'As stated in the tender document'}</td></tr>
    <tr><th>Proposed commencement</th><td>Within ____ days of contract award / purchase order</td></tr>
  </table>
  <p class="muted">Edit the work plan below to show realistic milestones within the required delivery period.</p>
  <table><tr><th style="width:8%">Stage</th><th>Activity</th><th style="width:22%">Timeline</th><th style="width:25%">Responsible</th></tr>
    <tr><td>1</td><td>Contract award acknowledgement and mobilisation</td><td>Day 0–____</td><td>${esc(d.company.contactPerson || '[Responsible person]')}</td></tr>
    <tr><td>2</td><td>Sourcing / preparation / manufacture / resource allocation</td><td>Day ____–____</td><td>[Responsible person]</td></tr>
    <tr><td>3</td><td>Delivery, installation or service execution</td><td>Day ____–____</td><td>[Responsible person]</td></tr>
    <tr><td>4</td><td>Inspection, handover and supporting documentation</td><td>Day ____–____</td><td>[Responsible person]</td></tr>
  </table>
  <p>We confirm that the above plan meets the required delivery period of <b>${esc(t.deliveryPeriod) || 'the tender document'}</b>.</p>`
}

function signatoryAuthorisationBody(d: DocData) {
  const { tender: t, company: c } = d
  return `<p class="muted">Complete this only when the person signing the bid is not a director authorised to bind the company.</p>
  <p>We, the undersigned directors of <b>${esc(c.name) || '____________________'}</b>
  (company registration number ${esc(c.regNumber) || '____________________'}), hereby authorise
  <b>${esc(c.signatory) || esc(c.contactPerson) || '____________________'}</b>, in their capacity as
  ${esc(c.signatoryTitle) || '____________________'}, to sign and submit the bid for tender
  <b>${esc(t.controlNumber) || '____________________'}</b> on the company's behalf, and to bind the company
  to all declarations, prices and commitments contained in that bid.</p>
  <table><tr><th style="width:38%">Director name</th><th>Signature</th><th style="width:18%">Date</th></tr>
  <tr><td>____________________</td><td>____________________</td><td>____________</td></tr>
  <tr><td>____________________</td><td>____________________</td><td>____________</td></tr>
  <tr><td>____________________</td><td>____________________</td><td>____________</td></tr></table>
  <table style="border:none;margin-top:24pt"><tr>
    <td style="border:none">Company stamp:</td>
    <td style="border:none">Date: _______________________</td>
  </tr></table>`
}

function beneficialOwnershipBody(d: DocData) {
  const { company: c } = d
  const blank = '<tr><td>____________________</td><td>____________________</td><td>____________________</td><td>______</td></tr>'
  return `<p>In accordance with the Public Procurement and Disposal of Public Assets (General) Regulations, 2018,
  <b>${esc(c.name) || '____________________'}</b> (company registration number
  ${esc(c.regNumber) || '____________________'}) declares the following natural persons to be its directors
  and ultimate beneficial owners:</p>
  <table><tr><th style="width:30%">Full name</th><th style="width:24%">National ID / passport</th>
  <th>Role (director / shareholder / beneficial owner)</th><th style="width:12%">% held</th></tr>
  ${blank}${blank}${blank}${blank}${blank}</table>
  <p>We confirm that the above information is true and complete and that no director or beneficial owner has been omitted.</p>
  <table style="border:none;margin-top:28pt"><tr>
    <td style="border:none">Signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

function litigationHistoryBody(d: DocData) {
  const { tender: t, company: c } = d
  const blank = '<tr><td>______</td><td>____________________</td><td>____________________</td><td>____________________</td></tr>'
  return `<p><b>${esc(c.name) || '____________________'}</b>, bidding for tender
  ${esc(t.controlNumber) || '____________________'}, declares its litigation, dispute and contract
  non-performance history over the last five (5) years as follows:</p>
  <table><tr><th style="width:10%">Year</th><th>Client / procuring entity</th><th>Matter / dispute</th><th style="width:24%">Outcome / status</th></tr>
  ${blank}${blank}${blank}</table>
  <p>☐ We confirm that the company has <b>no</b> pending litigation, arbitral awards, findings of
  non-performance or terminated contracts within the last five years.</p>
  <table style="border:none;margin-top:28pt"><tr>
    <td style="border:none">Signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

export function buildBidPackageFiles(d: DocData): BidPackageFile[] {
  const htmlByFile: Record<string, () => string> = {
    '00-Bid-Strategy-Brief.doc': () => standaloneDoc(d, 'Bid Strategy & Compliance Brief', bidStrategyBriefBody(d)),
    '01-Bid-Submission-Sheet.doc': () => standaloneDoc(d, 'Bid Submission Sheet', submissionLetterBody(d)),
    '02-Tender-Summary.doc': () => standaloneDoc(d, 'Tender Summary', tenderSummaryBody(d)),
    '03-Pricing-Schedule.doc': () => standaloneDoc(d, 'Pricing Schedule', pricingBody(d)),
    '04-Technical-Compliance.doc': () => standaloneDoc(d, 'Technical Compliance Statement', technicalComplianceBody(d)),
    '05-Delivery-Plan.doc': () => standaloneDoc(d, 'Delivery Plan', deliveryPlanBody(d)),
    '06-Bidder-Declaration.doc': () => standaloneDoc(d, 'Bidder Declaration', declarationBody(d)),
    '07-Compliance-Checklist.doc': () => standaloneDoc(d, 'Compliance Document Checklist', checklistBody(d)),
    '08-Signatory-Authorisation.doc': () => standaloneDoc(d, 'Signatory Authorisation', signatoryAuthorisationBody(d)),
    '09-Beneficial-Ownership-Declaration.doc': () => standaloneDoc(d, 'Beneficial Ownership Declaration', beneficialOwnershipBody(d)),
    '10-Litigation-History.doc': () => standaloneDoc(d, 'Litigation & Non-Performance History', litigationHistoryBody(d)),
    '11-Bid-Securing-Declaration.doc': () => standaloneDoc(d, 'Bid-Securing Declaration', bidSecuringDeclarationBody(d)),
  }
  return BID_PACKAGE_MANIFEST.filter((file) => !file.requiresFacts || d.facts).map((file) => ({
    ...file,
    html: htmlByFile[file.filename](),
  }))
}

export function buildWordDocument(title: string, bodyHtml: string) {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lexend:wght@100..900&display=swap">
<style>
body{font-family:Lexend,Arial,sans-serif;font-size:10.5pt;line-height:1.45;color:#0f172a}
h1{font-size:20pt;margin:0 0 4pt}
h2{font-size:13pt;margin:18pt 0 6pt;border-bottom:1.5pt solid #064e3b;padding-bottom:3pt;color:#064e3b}
table{width:100%;border-collapse:collapse;font-size:10pt;margin:6pt 0}
th,td{border:0.75pt solid #94a3b8;padding:4pt 6pt;text-align:left;vertical-align:top}
th{background:#ecfdf5}
.muted{color:#64748b}
</style></head><body>${bodyHtml}</body></html>`
}

function buildReadme(d: DocData, files: BidPackageFile[], attachments: File[]) {
  const required = d.checklist.filter((i) => i.required)
  const ready = required.filter((i) => i.checked).length
  return `TENDERPRENEUR — BID SUBMISSION PACKAGE\n\n` +
    `Tender: ${d.tender.controlNumber || d.tender.id} — ${d.tender.title || d.tender.projectName}\n` +
    `Procuring entity: ${d.tender.procuringEntity}\n` +
    `Closing date: ${d.tender.closingDate || 'Confirm on eGP'}\n` +
    `Generated: ${today()}\n\n` +
    `GENERATED DOCUMENTS\n${files.map((f) => `- ${f.filename}: ${f.description}`).join('\n')}\n\n` +
    `IMPORTANT — HOW eGP SUBMISSIONS WORK\n` +
    `- Most eGP tenders ask you to complete the official eligibility, technical and financial response\n` +
    `  templates inside the portal. These documents are supporting attachments and drafting aids —\n` +
    `  where the tender document prescribes a form or exact wording, use the official version.\n` +
    `- If the tender has separate technical and financial response sections, upload pricing ONLY in\n` +
    `  the financial section. Never upload 03-Pricing-Schedule.doc or the combined bid document to the\n` +
    `  technical response — disclosing prices in the technical envelope can disqualify your bid.\n` +
    `- If you are bidding as a joint venture, select "Joint Venture" on eGP and attach your JV agreement.\n\n` +
    `BEFORE YOU SUBMIT\n` +
    `1. Open each .doc file in Word and remove/edit every bracketed placeholder.\n` +
    `2. Sign, date and stamp the submission letter, pricing schedule, declaration and any authorisations.\n` +
    `3. Review the Supporting-Documents folder. It contains the ${attachments.length} supporting file${attachments.length === 1 ? '' : 's'} you attached in the checklist step.\n` +
    `4. Add any missing scanned certificates, payment receipts, bid security, brochures and CVs before uploading.\n` +
    `5. Upload the files exactly as requested on eGP before the closing time.\n\n` +
    `Checklist status when generated: ${ready}/${required.length} required supporting documents marked ready.\n`
}

export async function createBidPackageZip(d: DocData, attachments: File[] = []) {
  const { strToU8, zipSync } = await import('fflate')
  const files = buildBidPackageFiles(d)
  const zipEntries: Record<string, Uint8Array> = {
    'README.txt': strToU8(buildReadme(d, files, attachments)),
  }
  for (const file of files) {
    zipEntries[file.filename] = strToU8(`\ufeff${buildWordDocument(file.title, file.html)}`)
  }
  for (const [index, file] of attachments.entries()) {
    const name = `${String(index + 1).padStart(2, '0')}-${filePart(file.name)}`
    zipEntries[`Supporting-Documents/${name}`] = new Uint8Array(await file.arrayBuffer())
  }
  return {
    name: `Bid-Package-${filePart(d.tender.controlNumber || d.tender.id)}-${filePart(d.company.name || 'Bidder')}.zip`,
    data: zipSync(zipEntries, { level: 6 }),
  }
}
