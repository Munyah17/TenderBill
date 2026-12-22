import 'server-only'

import type { BidFacts } from './docgen'
import type { TenderDetail } from './types'

export type { BidFacts }

export interface ExtractedRequirement {
  text: string
}

export interface BidRequirementsResult {
  requirements: string[]
  sourceDoc: string
  sourceUrl: string
  facts?: BidFacts
}

// Every PRAZ Standard Bidding Document states what the bidder must return in a
// "You are requested to bid ... by completing and returning the following
// documentation: 1. ... 2. ..." paragraph in Part 1 — and many add a second
// "The following documents are also required: 1. ..." list. We download the
// tender's own bidding document and lift those lists verbatim so the checklist
// reflects what THIS tender actually asks for, not a generic superset.
// Each intro phrase opens its own numbered run; later numbered lists in the
// document (evaluation stages, contract clauses) are never intros.
const LIST_INTRO =
  /requested to bid|completing and returning|following documentation\s*:|following documents are (?:also )?required\s*:/gi

// Page furniture and follow-on paragraphs that lossy PDF extraction glues onto
// item text.
const PAGE_FURNITURE =
  /--\s*\d+\s*of\s*\d+\s*--|Page\s+\d+\s+of\s+\d+|PROCUREMENT REFERENCE[^\n]*|BIDDING DOCUMENT FOR[^\n]*/gi

const TRAILING_PROSE =
  /\s+(?:NOTE\s*:|NB\s*:|You are advised|Bidders? are advised|The following documents?|The standard forms|All pages of|Bids? must be|All bids|Late bids|The Procuring Entity|PART\s+\d\s*:)[\s\S]*$/i

const cache = new Map<string, { result: BidRequirementsResult | null; at: number }>()
const CACHE_TTL = 6 * 60 * 60 * 1000

// Generic site links the eGP detail page lists for every tender — never the
// tender's own bidding document.
const GENERIC_DOC = /about|terms|privacy|policy|manual|user guide|help|frequently/i
const GENERIC_URL = /CMS_DOCUMENTS|view_downloading|CmsHomePages|help_document/i

function candidateDocuments(documents: { name: string; url: string }[]) {
  const tenderDocs = documents.filter((d) => !GENERIC_DOC.test(d.name) && !GENERIC_URL.test(d.url))
  const named = tenderDocs.filter((d) =>
    /bidding|bid[_ -]?doc|standard|tender[_ -]?doc|rfq|request for|sbd/i.test(d.name + d.url))
  return [...named, ...tenderDocs.filter((d) => !named.includes(d))]
}

async function bufferToText(buffer: Buffer): Promise<string | null> {
  if (buffer.length < 200) return null
  const head = buffer.subarray(0, 5).toString('latin1')
  if (head === '%PDF-') {
    const { PDFParse } = await import('pdf-parse')
    const parser = new PDFParse({ data: buffer })
    try {
      const parsed = await parser.getText()
      return parsed.text
    } finally {
      await parser.destroy()
    }
  }
  const text = buffer.toString('utf8')
  if (/<html|<body/i.test(text)) {
    const cheerio = await import('cheerio')
    return cheerio.load(text).text()
  }
  // .doc/.docx binaries aren't parsed — text extraction there is unreliable.
  if (buffer.subarray(0, 2).toString('latin1') === 'PK' || head.includes('ÐÏ')) return null
  return text
}

async function fetchDocumentText(url: string): Promise<string | null> {
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) return null
  return bufferToText(Buffer.from(await res.arrayBuffer()))
}

// Pull the numbered items out of the "following documentation" paragraph.
// PDF text extraction loses layout, so we tolerate wrapped lines: an item runs
// until the next "n." marker. Only the leading run of consecutive numbers is
// kept — stray numbers later in the window (page numbers, dates) don't count.
// Sentences that carry pass/fail consequences — the things that quietly kill
// bids. Extracted verbatim and surfaced as warnings.
const FATAL_CLAUSE =
  /[^.]{10,400}?(?:automatic disqualification|non-?responsive|will be rejected|be disqualified|lead to disqualification|may be rejected|shall be rejected)\b[^.]{0,240}?\.?/gi

const EVAL_INTRO = /evaluation criteria|following criteria/i

export function extractBidFacts(text: string): BidFacts {
  // PDF extraction splits hyphenated words across lines both ways ("non-\nresponsive" and "non\n-responsive") — rejoin both.
  const clean = text
    .replace(/(\w)-\s*\n\s*(\w)/g, '$1$2')
    .replace(/(\w)\s*\n\s*-(\w)/g, '$1$2')
    .replace(PAGE_FURNITURE, ' ')
  const facts: BidFacts = { disqualifiers: [], evaluationCriteria: [], specItems: [] }

  const validity =
    clean.match(/bid validity(?:\s+period)?\s*(?:of|is|:)?\s*(\d{2,3})\s*days/i) ??
    clean.match(/(?:remain|be)\s+valid[^.]{0,60}?(\d{2,3})\s*days/i) ??
    clean.match(/(\d{2,3})\s*days[^.]{0,40}?bid validity/i)
  if (validity) facts.bidValidityDays = parseInt(validity[1], 10)

  const delivery =
    clean.match(/deliver\w*[^.]{0,80}?within\s*(\d{1,3})\s*days/i) ??
    clean.match(/within\s*(\d{1,3})\s*days[^.]{0,60}?deliver/i)
  if (delivery) facts.deliveryDays = parseInt(delivery[1], 10)

  const currency = clean.match(/(?:priced|quoted|evaluation|bids? must be)\s+in\s+(USD|US\$|ZiG|ZWG|ZWL|Zimbabwe)/i)
  if (currency) facts.currency = currency[1] === 'US$' ? 'USD' : currency[1].toUpperCase()

  const cat =
    clean.match(/category\s+([A-Z]{2}\d{3,4})\b/i) ??
    clean.match(/category[^()]{0,160}?\(([A-Z]{2}\d{3,4})\)/i)
  if (cat) facts.prazCategory = cat[1].toUpperCase()

  // Payment-terms paragraph: the sentence containing the keyword plus the two
  // sentences around it (period-bounded, tolerating line wraps).
  const payment = clean.match(
    /[^.]*(?:advance payment|payment shall be effected|payment terms must|payment schedule is stated)[^.]*\.(?:[^.]*\.){0,2}/i)
  if (payment) facts.paymentTermsNote = payment[0].replace(/\s+/g, ' ').trim()

  const copies = clean.match(
    /[^.]*\b(?:one|two|three|four|five|\d)\s*\(?\d+\)?\s*copies of\s+(?:your\s+|the\s+)?(?:proposal|bid|bidding|tender)[^.]*\.(?:[^.]*\.)?/i)
  if (copies) facts.copiesNote = copies[0].replace(/\s+/g, ' ').trim()

  if (/(?:submitted?|submission)[^.\n]{0,40}?(?:eGP|portal)/i.test(clean)) {
    facts.submissionChannel = 'eGP portal (egp.praz.org.zw)'
  }

  const seenFatal = new Set<string>()
  for (const m of clean.matchAll(FATAL_CLAUSE)) {
    const s = m[0].replace(/\s+/g, ' ').replace(/^\W+|\W+$/g, '').trim()
    const key = s.toLowerCase()
    if (s.length > 30 && s.length < 500 && !seenFatal.has(key)) {
      seenFatal.add(key)
      facts.disqualifiers.push(s)
    }
    if (facts.disqualifiers.length >= 8) break
  }

  // Evaluation criteria: numbered runs ("1 Adherence … 2 Submit …") or lettered
  // runs ("(a) Delivery schedule: …") — each item runs to the next label.
  const evalIdx = clean.search(EVAL_INTRO)
  if (evalIdx >= 0) {
    const window = clean.slice(evalIdx, evalIdx + 4000)
    let expect = 1
    let m: RegExpExecArray | null
    const numRe = /(?:^|\n)\s*(\d{1,2})[.)]?\s{1,4}([A-Z][^]*?)(?=\n\s*\d{1,2}[.)]?\s|$)/g
    while ((m = numRe.exec(window))) {
      if (parseInt(m[1], 10) !== expect) break
      const item = m[2]
        .replace(TRAILING_PROSE, '')
        .replace(/\s+\(?[a-z]\)\s+[A-Z][\s\S]*$/, '')
        .replace(/\s+/g, ' ')
        .replace(/[.,;\s]+$/, '')
        .trim()
      if (item.length < 6) break
      facts.evaluationCriteria.push(item.slice(0, 400))
      if (++expect > 30) break
    }
    if (facts.evaluationCriteria.length === 0) {
      let expectCh = 97 // 'a'
      const alphaRe = /(?:^|\n)\s*\(?([a-z])\)?[.)]?\s{1,4}([A-Z][^]*?)(?=\n\s*\(?[a-z]\)?[.)]?\s|$)/g
      while ((m = alphaRe.exec(window))) {
        if (m[1].charCodeAt(0) !== expectCh) break
        const item = m[2].replace(TRAILING_PROSE, '').replace(/\s+/g, ' ').replace(/[.,;\s]+$/, '').trim()
        if (item.length < 6) break
        facts.evaluationCriteria.push(item.slice(0, 400))
        if (++expectCh > 122) break
      }
    }
  }

  // Statement-of-requirements / spec-table rows — best effort for pre-filling
  // the pricing and technical-compliance rows. The real tables live in Part 2.
  // The true section heading is uppercase "PART 2:" and recurs as a page
  // header — take the first one past the intro; end the window where the
  // contract section begins (contract clause numbers masquerade as spec rows).
  const partTwo =
    [...clean.matchAll(/PART\s*2\s*[:—-]/g)].find((m) => m.index! > 1500) ??
    [...clean.matchAll(/part\s*2\s*[:—-]/gi)].find((m) => m.index! > 1500)
  let sorStart = partTwo?.index ?? -1
  if (sorStart < 0) {
    const markers = [...clean.matchAll(/statement of requirements|list of goods|technical specification|price schedule/gi)]
    sorStart = markers.length ? markers[markers.length - 1].index! : -1
  }
  if (sorStart >= 0) {
    const endMatch = clean
      .slice(sorStart + 500)
      .search(/part\s*3\s*[:—-]|contract agreement|in witness whereof|general conditions of contract|special conditions of contract|bank guarantee/i)
    const sorEnd = endMatch >= 0 ? sorStart + 500 + endMatch : sorStart + 22000
    const window = clean.slice(sorStart, Math.min(sorEnd, sorStart + 22000))
    const seenDesc = new Set<string>()
    const pushItem = (no: string, rawDesc: string, qty: number) => {
      const desc = rawDesc.replace(/\s+/g, ' ').replace(/[.,;\s]+$/, '').trim()
      if (desc.length < 8 || desc.length > 220 || qty < 0 || qty > 99999) return
      if (/page|part\s+\d|section\s+\d|chapter|criteria|incoterm|conditions|declaration|agreement/i.test(desc)) return
      const key = desc.toLowerCase().slice(0, 60)
      if (seenDesc.has(key)) return
      seenDesc.add(key)
      facts.specItems.push({ itemNo: no, description: desc, quantity: qty })
    }
    // Hierarchical spec-parameter rows ("1.00 Heating bypass SOV …",
    // "2.01 Code: …") — only runs of >=3 consecutive same-prefix siblings are
    // real spec tables; contract clauses ("5.05 …", "23.2 …") never form runs.
    const specMatches: { no: string; a: number; b: number; desc: string }[] = []
    for (const m of window.matchAll(/(?:^|\n)\s*(\d{1,2})\.(\d{1,2})\s+([^\n]{4,170})/g)) {
      specMatches.push({ no: `${m[1]}.${m[2]}`, a: parseInt(m[1], 10), b: parseInt(m[2], 10), desc: m[3] })
    }
    let run: typeof specMatches = []
    const flushRun = () => {
      if (run.length >= 3) for (const r of run) pushItem(r.no, r.desc, 0)
      run = []
    }
    for (const s of specMatches) {
      const prev = run[run.length - 1]
      if (prev && s.a === prev.a && s.b === prev.b + 1) {
        run.push(s)
      } else {
        flushRun()
        if (s.b <= 1) run.push(s)
      }
    }
    flushRun()
    let m: RegExpExecArray | null
    // Flat rows with a trailing quantity ("1. Provision of X 1",
    // "1. 5-2way Sov Complete With Base Plate EA 20").
    const rowRe = /(?:^|\n)\s*(\d{1,2})[.)]\s+([^\n]{6,140}?)\s{1,4}(?:[A-Z]{2,5}\s+)?(\d{1,5})\s*(?=\n|$)/g
    while ((m = rowRe.exec(window)) && facts.specItems.length < 60) {
      pushItem(m[1], m[2], parseInt(m[3], 10))
    }
    // Multi-line cells: description wraps over 2-5 lines, quantity alone on the
    // last line ("1.\nProvision Of MDA Property\nManagement Software\nComputer\nSystems\n1").
    const wrapRe = /(?:^|\n)\s*(\d{1,2})\.\s+((?:(?!\s*\d+\s*(?:\n|$))[^\n]*\n){1,5})\s{0,8}(\d{1,5})\s*(?=\n|$)/g
    while ((m = wrapRe.exec(window)) && facts.specItems.length < 60) {
      pushItem(m[1], m[2], parseInt(m[3], 10))
    }
  }
  return facts
}

// Entry point for a user-uploaded bidding document (the SBD they downloaded
// from eGP "My Opportunities") — same extraction, no URL fetch needed.
export async function extractRequirementsFromFile(file: File): Promise<BidRequirementsResult | null> {
  try {
    const text = await bufferToText(Buffer.from(await file.arrayBuffer()))
    if (!text) return null
    const requirements = extractRequiredList(text)
    const facts = extractBidFacts(text)
    if (!requirements.length && !facts.evaluationCriteria.length && !facts.specItems.length) return null
    return { requirements, sourceDoc: file.name, sourceUrl: '', facts }
  } catch {
    return null
  }
}

export function extractRequiredList(text: string): string[] {
  const clean = text.replace(PAGE_FURNITURE, ' ')
  const intros: number[] = []
  for (const m of clean.matchAll(LIST_INTRO)) intros.push(m.index)
  if (!intros.length) return []

  // Each intro gets its own window ending at the next intro. Within a window we
  // take the leading run of strictly consecutive numbers — plain "1. 2. 3." or
  // hierarchical "1.1.1. 1.1.2. …" where each item is the previous number with
  // its last component incremented. The first mismatch ends that list, so
  // unrelated numbered content further down (evaluation stages, clause
  // numbers) can't leak in.
  const items: string[] = []
  for (let k = 0; k < intros.length; k++) {
    const window = clean.slice(intros[k], Math.min(intros[k + 1] ?? Infinity, intros[k] + 8000))
    const re = /(?:^|[\s;])(\d{1,2}(?:\.\d{1,2}){0,3})[.)]\s+([^]*?)(?=(?:[\s;]\d{1,2}(?:\.\d{1,2}){0,3}[.)])|$)/g
    let m: RegExpExecArray | null
    let expect: number[] | null = null
    while ((m = re.exec(window))) {
      const n = m[1].split('.').map(Number)
      if (expect === null) {
        // First item must be a list start: "1", "1.1", "1.1.1", "2.3.1" …
        if (n[n.length - 1] !== 1) break
        expect = n
      } else {
        const wanted = [...expect.slice(0, -1), expect[expect.length - 1] + 1]
        if (n.length !== wanted.length || n.some((v, i) => v !== wanted[i])) break
        expect = n
      }
      const item = m[2]
        .replace(TRAILING_PROSE, '')
        .replace(/\s+/g, ' ')
        .replace(/[.,;\s]+$/, '')
        .trim()
      if (item.length < 8) break
      items.push(item.slice(0, 900))
      if (items.length > 60) break
    }
  }

  // Numbered items often contain bullet sub-requirements ("6. A copy of • X • Y")
  // — split the bullets into their own requirements, gluing short lead-ins like
  // "A copy of" onto the first bullet. Exact duplicates across lists are dropped.
  const seen = new Set<string>()
  const expanded: string[] = []
  for (const s of items) {
    // Wingdings/Symbol-font bullets surface as private-use codepoints (\uf0b7 etc.)
    const parts = s.split(/\s*[•◦▪▫‣·]\s*/).map((p) => p.trim()).filter(Boolean)
    const list =
      parts.length <= 1
        ? [s]
        : parts[0].length < 20
          ? [`${parts[0]} ${parts[1]}`.trim(), ...parts.slice(2)]
          : parts
    for (const p of list) {
      const key = p.toLowerCase()
      if (p && !seen.has(key)) {
        seen.add(key)
        expanded.push(p)
      }
    }
  }
  return expanded
}

// Fallback when the bidding document isn't downloadable: the detail page's
// description often still names requirements (site visits, samples, security).
const REQUIREMENT_HINT =
  /bid securing|bid security|bid bond|site visit|pre-?bid|compulsory|mandatory|samples?|demonstration|reference letters?|power of attorney|beneficial owner|litigation|company profile|brochure|datasheet|warranty|validity|tax clearance|nssa|registration certificate/i

function inferFromText(text: string): string[] {
  return text
    .split(/(?<=[.;])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 15 && s.length < 300 && REQUIREMENT_HINT.test(s))
    .slice(0, 15)
}

export async function extractBidRequirements(tender: TenderDetail): Promise<BidRequirementsResult | null> {
  const hit = cache.get(tender.id)
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.result

  let result: BidRequirementsResult | null = null
  try {
    for (const doc of candidateDocuments(tender.documents).slice(0, 3)) {
      const text = await fetchDocumentText(doc.url)
      if (!text) continue
      const requirements = extractRequiredList(text)
      if (requirements.length) {
        result = { requirements, sourceDoc: doc.name, sourceUrl: doc.url, facts: extractBidFacts(text) }
        break
      }
    }
    if (!result) {
      const inferred = inferFromText(`${tender.title}. ${tender.description}`)
      if (inferred.length) {
        result = { requirements: inferred, sourceDoc: 'the tender notice', sourceUrl: tender.sourceUrl }
      }
    }
  } catch {
    result = null
  }
  cache.set(tender.id, { result, at: Date.now() })
  return result
}
