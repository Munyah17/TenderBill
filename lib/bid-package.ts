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

function submissionLetterBody(d: DocData) {
  const { tender: t, company: c } = d
  return `<p>To: The Accounting Officer,<br><b>${esc(t.procuringEntity)}</b>${t.entityAddress ? `<br>${esc(t.entityAddress)}` : ''}</p>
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
  ${esc(c.name) || '[Company Name — edit in Word]'} · ${esc(c.phone) || '[Phone]'}</p>`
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
  <table style="border:none;margin-top:24pt"><tr>
    <td style="border:none">Authorised signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

function checklistBody(d: DocData) {
  const rows = d.checklist.map((i) => `<tr><td style="width:18pt;text-align:center">${i.checked ? '☑' : '☐'}</td>
    <td>${esc(i.label)}${i.required ? '' : ' <span class="muted">(if applicable)</span>'}${i.hint ? `<br><span class="muted">${esc(i.hint)}</span>` : ''}</td></tr>`).join('')
  return `<p class="muted">Attach the following with the eGP submission. Required items must all be present before upload.</p><table>${rows}</table>`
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
    <li>Our bid remains valid for ${esc(t.bidValidityDays) || '90'} days from ${esc(t.closingDate)}.</li>
  </ul>
  <table style="border:none;margin-top:28pt"><tr>
    <td style="border:none">Signature: _______________________</td>
    <td style="border:none">Date: _______________________</td>
    <td style="border:none">Company stamp:</td>
  </tr></table>`
}

function technicalComplianceBody(d: DocData) {
  const rows = d.tender.lineItems.length
    ? d.tender.lineItems.map((item, index) => `<tr>
      <td>${index + 1}</td>
      <td>${esc(item.lotDescription || item.lotName || 'Requirement')}<br><span class="muted">UNSPSC: ${esc(item.unspsc || '—')}</span></td>
      <td>[Describe exactly what you are offering — brand, model, specification, standard]</td>
      <td>Comply / Deviation: ________</td></tr>`).join('')
    : `<tr><td>1</td><td>[Copy each mandatory technical requirement from the tender document]</td><td>[Describe your offered response]</td><td>Comply / Deviation: ________</td></tr>`
  return `<p class="muted">Complete a response for every technical requirement in the official Standard Bidding Document. Do not leave a mandatory requirement unanswered.</p>
  <table><tr><th style="width:6%">#</th><th style="width:34%">Tender requirement</th><th>Offered response</th><th style="width:18%">Compliance</th></tr>${rows}</table>
  <p style="margin-top:18pt">Prepared by: _______________________ &nbsp;&nbsp; Signature: _______________________ &nbsp;&nbsp; Date: ____________</p>`
}

function deliveryPlanBody(d: DocData) {
  const { tender: t } = d
  return `<table>
    <tr><th style="width:30%">Required delivery period</th><td>${esc(t.deliveryPeriod) || 'As stated in the tender document'}</td></tr>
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

export function buildBidPackageFiles(d: DocData): BidPackageFile[] {
  return [
    {
      filename: '01-Bid-Submission-Letter.doc',
      title: 'Bid Submission Letter',
      description: 'Formal letter addressed to the procuring entity. Sign, date and stamp it.',
      html: standaloneDoc(d, 'Bid Submission Letter', submissionLetterBody(d)),
    },
    {
      filename: '02-Tender-Summary.doc',
      title: 'Tender Summary',
      description: 'Reference sheet matching the generated documents to the eGP tender record.',
      html: standaloneDoc(d, 'Tender Summary', tenderSummaryBody(d)),
    },
    {
      filename: '03-Pricing-Schedule.doc',
      title: 'Pricing Schedule',
      description: 'Complete priced schedule with VAT handling and signature block.',
      html: standaloneDoc(d, 'Pricing Schedule', pricingBody(d)),
    },
    {
      filename: '04-Technical-Compliance.doc',
      title: 'Technical Compliance Statement',
      description: 'Editable response template for specifications and line-item compliance.',
      html: standaloneDoc(d, 'Technical Compliance Statement', technicalComplianceBody(d)),
    },
    {
      filename: '05-Delivery-Plan.doc',
      title: 'Delivery Plan',
      description: 'Editable delivery/mobilisation plan aligned to the tender deadline.',
      html: standaloneDoc(d, 'Delivery Plan', deliveryPlanBody(d)),
    },
    {
      filename: '06-Bidder-Declaration.doc',
      title: 'Bidder Declaration',
      description: 'Validity, eligibility and no-conflict declaration. Sign, date and stamp it.',
      html: standaloneDoc(d, 'Bidder Declaration', declarationBody(d)),
    },
    {
      filename: '07-Compliance-Checklist.doc',
      title: 'Compliance Document Checklist',
      description: 'Submission checklist showing required and optional supporting documents.',
      html: standaloneDoc(d, 'Compliance Document Checklist', checklistBody(d)),
    },
  ]
}

function wordDocument(title: string, bodyHtml: string) {
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
body{font-family:Georgia,serif;font-size:10.5pt;line-height:1.45;color:#0f172a}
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
  return `TENDER BILL — BID SUBMISSION PACKAGE\n\n` +
    `Tender: ${d.tender.controlNumber || d.tender.id} — ${d.tender.title || d.tender.projectName}\n` +
    `Procuring entity: ${d.tender.procuringEntity}\n` +
    `Closing date: ${d.tender.closingDate || 'Confirm on eGP'}\n` +
    `Generated: ${today()}\n\n` +
    `GENERATED DOCUMENTS\n${files.map((f) => `- ${f.filename}: ${f.description}`).join('\n')}\n\n` +
    `BEFORE YOU SUBMIT\n` +
    `1. Open each .doc file in Word and remove/edit every bracketed placeholder.\n` +
    `2. Sign, date and stamp the submission letter, pricing schedule and declaration.\n` +
    `3. Review the Supporting-Documents folder. It contains the ${attachments.length} supporting file${attachments.length === 1 ? '' : 's'} you attached in the checklist step.\n` +
    `4. Add any missing scanned certificates, payment receipts, bid security, brochures and CVs before uploading.\n` +
    `5. Upload the files exactly as requested on eGP before the closing time.\n\n` +
    `Checklist status when generated: ${ready}/${required.length} required supporting documents marked ready.\n`
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export async function createBidPackageZip(d: DocData, attachments: File[] = []) {
  const { strToU8, zipSync } = await import('fflate')
  const files = buildBidPackageFiles(d)
  const zipEntries: Record<string, Uint8Array> = {
    'README.txt': strToU8(buildReadme(d, files, attachments)),
  }
  for (const file of files) {
    zipEntries[file.filename] = strToU8(`\ufeff${wordDocument(file.title, file.html)}`)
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

export async function downloadBidPackageZip(d: DocData, attachments: File[] = []) {
  const zip = await createBidPackageZip(d, attachments)
  downloadBlob(new Blob([zip.data], { type: 'application/zip' }), zip.name)
}
