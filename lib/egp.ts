import * as cheerio from 'cheerio'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { get } from 'node:https'
import { join } from 'node:path'
import { rootCertificates } from 'node:tls'
import { classifyTender } from './categories'
import { createAdminClient } from './supabase/admin'
import type { AwardNotice, LineItem, ScanState, TenderDetail, TenderSummary } from './types'

const BASE = 'https://egp.praz.org.zw'
// The portal's routes are base64-encoded "Controller/action" after /egp-
const INDEX_URL = `${BASE}/egp-SW5kZXhlcy9pbmRleA==`
const PAGE_URL = (page: number) =>
  `${BASE}/index?url=egp-SW5kZXhlcy9pbmRleA%3D%3D&page=${page}&direction=BulletinBoardLive.id`
export const DETAIL_URL = (id: string) => `${BASE}/Indexes/viewLiveTenderDetails/${id}`
export const AWARD_NOTICE_URL = (id: string) => `${BASE}/Indexes/viewAwardNotice/${id}`
const AWARDS_PAGE_URL = (page: number) => `${BASE}/Indexes/getAwardNotices?page=${page}`

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

const SECTIGO_R36_CA = `-----BEGIN CERTIFICATE-----
MIIGTDCCBDSgAwIBAgIQOXpmzCdWNi4NqofKbqvjsTANBgkqhkiG9w0BAQwFADBf
MQswCQYDVQQGEwJHQjEYMBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTYwNAYDVQQD
Ey1TZWN0aWdvIFB1YmxpYyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gUm9vdCBSNDYw
HhcNMjEwMzIyMDAwMDAwWhcNMzYwMzIxMjM1OTU5WjBgMQswCQYDVQQGEwJHQjEY
MBYGA1UEChMPU2VjdGlnbyBMaW1pdGVkMTcwNQYDVQQDEy5TZWN0aWdvIFB1Ymxp
YyBTZXJ2ZXIgQXV0aGVudGljYXRpb24gQ0EgRFYgUjM2MIIBojANBgkqhkiG9w0B
AQEFAAOCAY8AMIIBigKCAYEAljZf2HIz7+SPUPQCQObZYcrxLTHYdf1ZtMRe7Yeq
RPSwygz16qJ9cAWtWNTcuICc++p8Dct7zNGxCpqmEtqifO7NvuB5dEVexXn9RFFH
12Hm+NtPRQgXIFjx6MSJcNWuVO3XGE57L1mHlcQYj+g4hny90aFh2SCZCDEVkAja
EMMfYPKuCjHuuF+bzHFb/9gV8P9+ekcHENF2nR1efGWSKwnfG5RawlkaQDpRtZTm
M64TIsv/r7cyFO4nSjs1jLdXYdz5q3a4L0NoabZfbdxVb+CUEHfB0bpulZQtH1Rv
38e/lIdP7OTTIlZh6OYL6NhxP8So0/sht/4J9mqIGxRFc0/pC8suja+wcIUna0HB
pXKfXTKpzgis+zmXDL06ASJf5E4A2/m+Hp6b84sfPAwQ766rI65mh50S0Di9E3Pn
2WcaJc+PILsBmYpgtmgWTR9eV9otfKRUBfzHUHcVgarub/XluEpRlTtZudU5xbFN
xx/DgMrXLUAPaI60fZ6wA+PTAgMBAAGjggGBMIIBfTAfBgNVHSMEGDAWgBRWc1hk
lfmSGrASKgRieaFAFYghSTAdBgNVHQ4EFgQUaMASFhgOr872h6YyV6NGUV3LBycw
DgYDVR0PAQH/BAQDAgGGMBIGA1UdEwEB/wQIMAYBAf8CAQAwHQYDVR0lBBYwFAYI
KwYBBQUHAwEGCCsGAQUFBwMCMBsGA1UdIAQUMBIwBgYEVR0gADAIBgZngQwBAgEw
VAYDVR0fBE0wSzBJoEegRYZDaHR0cDovL2NybC5zZWN0aWdvLmNvbS9TZWN0aWdv
UHVibGljU2VydmVyQXV0aGVudGljYXRpb25Sb290UjQ2LmNybDCBhAYIKwYBBQUH
AQEEeDB2ME8GCCsGAQUFBzAChkNodHRwOi8vY3J0LnNlY3RpZ28uY29tL1NlY3Rp
Z29QdWJsaWNTZXJ2ZXJBdXRoZW50aWNhdGlvblJvb3RSNDYucDdjMCMGCCsGAQUF
BzABhhdodHRwOi8vb2NzcC5zZWN0aWdvLmNvbTANBgkqhkiG9w0BAQwFAAOCAgEA
YtOC9Fy+TqECFw40IospI92kLGgoSZGPOSQXMBqmsGWZUQ7rux7cj1du6d9rD6C8
ze1B2eQjkrGkIL/OF1s7vSmgYVafsRoZd/IHUrkoQvX8FZwUsmPu7amgBfaY3g+d
q1x0jNGKb6I6Bzdl6LgMD9qxp+3i7GQOnd9J8LFSietY6Z4jUBzVoOoz8iAU84OF
h2HhAuiPw1ai0VnY38RTI+8kepGWVfGxfBWzwH9uIjeooIeaosVFvE8cmYUB4TSH
5dUyD0jHct2+8ceKEtIoFU/FfHq/mDaVnvcDCZXtIgitdMFQdMZaVehmObyhRdDD
4NQCs0gaI9AAgFj4L9QtkARzhQLNyRf87Kln+YU0lgCGr9HLg3rGO8q+Y4ppLsOd
unQZ6ZxPNGIfOApbPVf5hCe58EZwiWdHIMn9lPP6+F404y8NNugbQixBber+x536
WrZhFZLjEkhp7fFXf9r32rNPfb74X/U90Bdy4lzp3+X1ukh1BuMxA/EEhDoTOS3l
7ABvc7BYSQubQ2490OcdkIzUh3ZwDrakMVrbaTxUM2p24N6dB+ns2zptWCva6jzW
r8IWKIMxzxLPv5Kt3ePKcUdvkBU/smqujSczTzzSjIoR5QqQA6lN1ZRSnuHIWCvh
JEltkYnTAH41QJ6SAWO66GrrUESwN/cgZzL4JLEqz1Y=
-----END CERTIFICATE-----`

const EGP_CA = [...rootCertificates, SECTIGO_R36_CA]

function requestHtml(url: string, redirects = 0): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = get(url, {
      ca: EGP_CA,
      headers: {
        'User-Agent': UA,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${BASE}/`,
      },
      timeout: 30_000,
    }, (response) => {
      const status = response.statusCode ?? 0
      if (status >= 300 && status < 400 && response.headers.location && redirects < 3) {
        response.resume()
        resolve(requestHtml(new URL(response.headers.location, url).toString(), redirects + 1))
        return
      }
      if (status < 200 || status >= 300) {
        response.resume()
        reject(new Error(`HTTP ${status} for ${url}`))
        return
      }
      response.setEncoding('utf8')
      let html = ''
      response.on('data', (chunk) => { html += chunk })
      response.on('end', () => resolve(html))
      response.on('error', reject)
    })
    request.on('timeout', () => request.destroy(new Error(`Request timed out for ${url}`)))
    request.on('error', reject)
  })
}

async function fetchHtml(url: string, retries = 2): Promise<string> {
  let lastErr: unknown = null
  for (let i = 0; i <= retries; i++) {
    try {
      return await requestHtml(url)
    } catch (e) {
      lastErr = e
      if (i < retries) await new Promise((r) => setTimeout(r, 800 * (i + 1)))
    }
  }
  throw lastErr
}

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
}

// "29-Dec-2026 05:00 PM" -> epoch ms (parsed as local time, good enough for sorting/countdowns)
export function parseEgpDate(s: string): number | null {
  const m = s.match(/(\d{1,2})-([A-Za-z]{3,})-(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i)
  if (!m) return null
  const mon = MONTHS[m[2].slice(0, 3).toLowerCase()]
  if (mon === undefined) return null
  let h = parseInt(m[4], 10) % 12
  if (m[6].toUpperCase() === 'PM') h += 12
  return new Date(parseInt(m[3], 10), mon, parseInt(m[1], 10), h, parseInt(m[5], 10)).getTime()
}

const clean = (s: string | undefined | null) => (s ?? '').replace(/\s+/g, ' ').trim()

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const parts = [`${error.name}: ${error.message}`]
  let cause = error.cause
  while (cause) {
    parts.push(cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause))
    cause = cause instanceof Error ? cause.cause : undefined
  }
  return parts.join(' <- ')
}

export function parseIndexPage(html: string): { tenders: TenderSummary[]; maxPage: number; hasListingTable: boolean } {
  const $ = cheerio.load(html)
  const tenders: TenderSummary[] = []
  const hasListingTable = $('table').toArray().some((table) => {
    const header = clean($(table).find('tr').first().text())
    return /Tender Id/i.test(header) && /Tender Reference Number/i.test(header) && /Closing Date/i.test(header)
  })

  $('tr').each((_, tr) => {
    const link = $(tr).find('a[href*="viewLiveTenderDetails"]').first()
    if (!link.length) return
    const id = clean(link.text())
    const tds = $(tr).find('td')
    if (tds.length < 8) return
    const cell = (i: number) => clean($(tds[i]).text())
    const summary: TenderSummary = {
      id,
      controlNumber: cell(1),
      title: cell(2),
      categoryCodes: cell(3).split(',').map((s) => s.trim()).filter(Boolean),
      categoryNames: cell(4).split(',').map((s) => s.trim()).filter(Boolean),
      procuringEntity: cell(5),
      scope: cell(6),
      publishDate: cell(7),
      closingDate: cell(8),
      closingTs: parseEgpDate(cell(8)),
      priorityCategories: [],
      isPriority: false,
      source: 'egp',
    }
    const cls = classifyTender(summary)
    summary.priorityCategories = [...cls.priority, ...cls.other]
    summary.isPriority = cls.priority.length > 0
    tenders.push(summary)
  })

  let maxPage = 1
  $('a[href*="page="]').each((_, a) => {
    const m = ($(a).attr('href') ?? '').match(/[?&]page=(\d+)/)
    if (m) maxPage = Math.max(maxPage, parseInt(m[1], 10))
  })
  return { tenders, maxPage, hasListingTable }
}

// Detail pages render fields as "<label>Key:</label></br>value</br>" inside
// .tamoha_twelvepx columns — regex the column HTML for reliable extraction.
function parseLabelValues(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  const re = /<label>\s*([^<:]+?)\s*:\s*<\/label>([\s\S]*?)(?=<label>|$)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html))) {
    const key = clean(m[1])
    const frag = m[2].replace(/<br\s*\/?>|<\/br>/gi, ' ')
    const val = clean(cheerio.load(`<div>${frag}</div>`)('div').text())
    if (key) out[key.toLowerCase()] = val
  }
  return out
}

export function parseDetailPage(html: string, id: string): TenderDetail {
  const $ = cheerio.load(html)

  let fields: Record<string, string> = {}
  $('.tamoha_twelvepx').each((_, div) => {
    fields = { ...fields, ...parseLabelValues($(div).html() ?? '') }
  })
  const f = (k: string) => fields[k.toLowerCase()] ?? ''

  // Header: "Tender Id :xxx" + "Status : Published"
  const status = clean(
    $('.headerFont .col-sm-3').contents().filter((_, n) => n.type === 'text').text(),
  )

  // Entity block + title live in the centre column
  const centres = $('.col-sm-6 center.verdhana_twelvepx')
    .map((_, c) => clean($(c).text()))
    .get()
    .filter(Boolean)
  const title =
    clean($('.col-sm-6 .verdhana_fourteenpx .wrapped-long-string').first().text()) ||
    f('project name') ||
    ''

  let description = ''
  $('td').each((_, td) => {
    const b = $(td).find('b').first()
    if (/^description:?$/i.test(clean(b.text()))) {
      description = clean($(td).find('div').first().text())
    }
  })

  const lineItems: LineItem[] = []
  const itemTable = $('table.fixed_header').first()
  itemTable.find('tr').each((_, tr) => {
    const tds = $(tr).find('td')
    if (tds.length >= 5) {
      lineItems.push({
        itemNo: clean($(tds[0]).text()),
        unspsc: clean($(tds[1]).text()),
        lotName: clean($(tds[2]).text()),
        lotDescription: clean($(tds[3]).text()),
        quantity: clean($(tds[4]).text()),
        unitOfMeasure: clean($(tds[5]).text()),
      })
    }
  })

  // ---- attached tender documents ----
  // eGP lists attachments as links in a table/list near "Documents" /
  // "Attachments" headings; downloads usually need a logged-in supplier.
  const documents: { name: string; url: string }[] = []
  const seenDoc = new Set<string>()
  const addDoc = (name: string, href: string | undefined) => {
    const h = (href ?? '').trim()
    if (!h || h === '#' || /^javascript:/i.test(h) || /^mailto:/i.test(h)) return
    if (/viewLiveTenderDetails|egp-SW5k/i.test(h)) return
    const url = /^https?:\/\//i.test(h) ? h : `${BASE}${h.startsWith('/') ? '' : '/'}${h}`
    if (seenDoc.has(url)) return
    seenDoc.add(url)
    const label = clean(name) || decodeURIComponent(url.split('/').pop()?.split('?')[0] ?? '') || 'Tender document'
    documents.push({ name: label, url })
  }

  // (a) anchors inside blocks whose heading/label mentions documents/attachments/downloads
  $('b, strong, th, label, h1, h2, h3, h4, h5, h6, legend, caption').each((_, h) => {
    if (!/documents?|attachments?|downloads?/i.test(clean($(h).text()))) return
    const container = $(h).closest('table, td, div, section, fieldset, ul')
    container.find('a[href]').each((_, a) => addDoc(clean($(a).text()), $(a).attr('href')))
  })

  // (b) any anchor that looks like a file/download link anywhere on the page
  $('a[href]').each((_, a) => {
    const href = ($(a).attr('href') ?? '').trim()
    const text = clean($(a).text())
    const looksLikeDoc =
      /\.(pdf|docx?|xlsx?|pptx?|zip|rar|csv|txt)(\?|#|$)/i.test(href) ||
      /(download|attachment|getfile|document|tenderdoc)/i.test(href) ||
      (/tender/i.test(text) && /\.(pdf|docx?|zip)/i.test(text))
    if (looksLikeDoc) addDoc(text, href)
  })

  const partial: TenderSummary = {
    id,
    controlNumber: f('tender reference number'),
    title,
    categoryCodes: [],
    categoryNames: [],
    procuringEntity: f('procuring entity'),
    scope: '',
    publishDate: f('published date') || f('date created'),
    closingDate: f('closing date'),
    closingTs: parseEgpDate(f('closing date')),
    priorityCategories: [],
    isPriority: false,
    source: 'egp',
  }
  const cls = classifyTender({
    title: `${title} ${description}`,
    categoryNames: [f('required supplier categories')],
    categoryCodes: [],
  })
  partial.priorityCategories = [...cls.priority, ...cls.other]
  partial.isPriority = cls.priority.length > 0

  return {
    ...partial,
    status,
    bidValidityDays: f('bid validity period (in days)'),
    lotType: f('lot type'),
    procurementMethod: f('procurement method'),
    classOfProcurement: f('class of procurement'),
    procurementRules: f('applicable procurement rules'),
    fundingSource: f('funding source'),
    deliveryLocation: f('delivery/project location'),
    requiredSupplierCategories: f('required supplier categories'),
    deliveryPeriod: f('delivery period'),
    contactPerson: f('contact person'),
    dateCreated: f('date created'),
    entityAddress: centres.slice(1).join(', '),
    projectName: f('project name') || title,
    description,
    lineItems,
    publishedDate: f('published date'),
    lastUpdated: f('date last updated'),
    bidFormFee: f('bid form fee').replace(/[^0-9.]/g, '') || f('bid form fee'),
    spocFee: f('spoc fee').replace(/[^0-9.]/g, '') || f('spoc fee'),
    bidSecurity: f('bid security') || f('bid security amount') || f('bid security required') || f('bid bond'),
    siteVisit: f('site visit') || f('pre-bid meeting') || f('mandatory site visit') || f('pre bid meeting') || f('compulsory site visit'),
    approvedBudget: f('approved budget of the contract') || f('approved budget') || f('estimated budget'),
    addendums: f('tender addendums'),
    downloads: f('number of downloads'),
    documents,
    sourceUrl: DETAIL_URL(id),
  }
}

// ---------- scan state + cache (module-global, survives HMR via globalThis) ----------

interface EgpCache {
  tenders: TenderSummary[]
  fetchedAt: number | null
  details: Map<string, { data: TenderDetail; at: number }>
  /** tenderId -> award notice, merged onto summaries at serve time */
  awards: Map<string, AwardNotice>
  awardList: AwardNotice[]
  scan: ScanState
  scanningPromise: Promise<void> | null
}

const g = globalThis as unknown as { __egpCache?: EgpCache }
export const cache: EgpCache =
  g.__egpCache ??
  (g.__egpCache = {
    tenders: [],
    fetchedAt: null,
    details: new Map(),
    awards: new Map(),
    awardList: [],
    scan: {
      status: 'idle',
      pagesDone: 0,
      pagesTotal: 0,
      tendersFound: 0,
      startedAt: null,
      finishedAt: null,
      error: null,
    },
    scanningPromise: null,
  })

const DETAIL_TTL = 20 * 60 * 1000
// Hands-free auto-sync: the index is refreshed at most every 48 hours.
export const AUTO_SYNC_INTERVAL = 48 * 60 * 60 * 1000
export const LIST_TTL = AUTO_SYNC_INTERVAL

// ---- disk persistence so restarts don't force a rescan ----
const CACHE_DIR = join(process.cwd(), 'data', 'cache')
const LIST_FILE = join(CACHE_DIR, 'tenders.json')

function persistList() {
  if (process.env.VERCEL) return
  try {
    mkdirSync(CACHE_DIR, { recursive: true })
    writeFileSync(LIST_FILE, JSON.stringify({
      tenders: cache.tenders,
      awards: cache.awardList,
      fetchedAt: cache.fetchedAt,
    }))
  } catch (e) {
    console.error('[egp] cache write failed:', e)
  }
}

function restoreList() {
  if (process.env.VERCEL) return
  try {
    if (!existsSync(LIST_FILE)) return
    const raw = JSON.parse(readFileSync(LIST_FILE, 'utf-8'))
    if (Array.isArray(raw.tenders) && raw.tenders.length) {
      // backfill `source` for caches written before the field existed
      cache.tenders = raw.tenders.map((t: TenderSummary) => ({ ...t, source: t.source ?? 'egp' }))
      cache.fetchedAt = raw.fetchedAt ?? null
      cache.scan = { ...cache.scan, status: 'done', tendersFound: raw.tenders.length, finishedAt: new Date().toISOString() }
    }
    if (Array.isArray(raw.awards)) applyAwards(raw.awards)
  } catch (e) {
    console.error('[egp] cache restore failed:', e)
  }
}

restoreList()

// ---------- award notices ("who won") ----------

export function parseAwardsPage(html: string): AwardNotice[] {
  const $ = cheerio.load(html)
  const notices: AwardNotice[] = []
  $('tr').each((_, tr) => {
    const link = $(tr).find('a[href*="viewAwardNotice"]').first()
    if (!link.length) return
    const noticeId = (link.attr('href') ?? '').match(/viewAwardNotice\/(\d+)/)?.[1] ?? clean(link.text())
    const cell = (label: string) => clean($(tr).find(`td[data-label="${label}"]`).first().text())
    const tenderId = cell('Tender Id')
    if (!noticeId || !tenderId) return
    notices.push({
      noticeId,
      tenderId,
      title: cell('Award Title'),
      awardee: cell('Awardee'),
      awardDate: cell('Award Date'),
      sourceUrl: AWARD_NOTICE_URL(noticeId),
    })
  })
  return notices
}

/** Award-notice detail page — contract amount + procuring entity (absent from the list page). */
export function parseAwardNoticePage(html: string): { contractAmount: string; procuringEntity: string } {
  const $ = cheerio.load(html)
  let fields: Record<string, string> = {}
  $('.tamoha_twelvepx').each((_, div) => {
    fields = { ...fields, ...parseLabelValues($(div).html() ?? '') }
  })
  const procuringEntity = clean($('center.verdhana_bold_twelvepx').first().text())
  return { contractAmount: fields['contract amount'] ?? '', procuringEntity }
}

export async function getAwardNoticeDetails(noticeId: string): Promise<{ contractAmount: string; procuringEntity: string }> {
  return parseAwardNoticePage(await fetchHtml(AWARD_NOTICE_URL(noticeId)))
}

function applyAwards(notices: AwardNotice[]) {
  for (const notice of notices) {
    if (!cache.awards.has(notice.tenderId)) cache.awardList.push(notice)
    cache.awards.set(notice.tenderId, notice)
    const summary = cache.tenders.find((t) => t.id === notice.tenderId)
    if (summary) summary.award = notice
  }
}

// Award notices are append-only — scan the newest few pages each run.
const AWARD_PAGES = 3
async function syncAwards() {
  const pages = await Promise.allSettled(
    Array.from({ length: AWARD_PAGES }, (_, i) => fetchHtml(AWARDS_PAGE_URL(i + 1)).then(parseAwardsPage)),
  )
  const notices = pages.flatMap((p) => (p.status === 'fulfilled' ? p.value : []))
  if (!notices.length) return
  applyAwards(notices)

  const client = createAdminClient()
  if (client) {
    try {
      const now = new Date().toISOString()
      const rows = notices.map((n) => ({
        notice_id: Number(n.noticeId), tender_id: n.tenderId, title: n.title,
        awardee: n.awardee, award_date: n.awardDate, source_url: n.sourceUrl, updated_at: now,
      })).filter((r) => Number.isFinite(r.notice_id))
      for (let i = 0; i < rows.length; i += 100) {
        const { error } = await client.from('tender_awards').upsert(rows.slice(i, i + 100), { onConflict: 'notice_id' }).abortSignal(AbortSignal.timeout(12_000))
        if (error) throw new Error(error.message)
      }
    } catch {
      console.error('[egp] award sync to database failed')
    }
  }
}

async function startSyncRun(startedAt: string) {
  let client: ReturnType<typeof createAdminClient> = null
  let id: number | null = null
  try {
    client = createAdminClient()
    if (client) {
      const { data, error } = await client.from('sync_runs').insert({ status: 'running', started_at: startedAt })
        .select('id').abortSignal(AbortSignal.timeout(5_000)).single()
      if (error) console.error('[egp] sync history insert failed:', error.code)
      else id = data.id
    }
  } catch {
    console.error('[egp] could not start sync history')
  }
  return { client, id }
}

async function finishSyncRun(
  { client, id }: Awaited<ReturnType<typeof startSyncRun>>,
  scan: ScanState,
  tenders: TenderSummary[],
  failedPages: number,
) {
  if (!client) return
  let error = scan.error ?? (failedPages ? `${failedPages} tender listing page(s) could not be fetched` : null)
  try {
    const now = new Date().toISOString()
    const rows = tenders.map((tender) => ({
      id: tender.id,
      control_number: tender.controlNumber,
      title: tender.title,
      category_codes: tender.categoryCodes,
      category_names: tender.categoryNames,
      procuring_entity: tender.procuringEntity,
      scope: tender.scope,
      publish_date: tender.publishDate,
      closing_date: tender.closingDate,
      closing_ts: tender.closingTs === null ? null : new Date(tender.closingTs).toISOString(),
      priority_categories: tender.priorityCategories,
      approved_budget: tender.approvedBudget ?? null,
      source_available: true,
      last_seen: now,
      updated_at: now,
    }))
    const signal = AbortSignal.timeout(12_000)
    // Snapshot previous rows before the upsert so changed/closed tenders can
    // trigger notifications to users who follow them.
    let previous: Map<string, { closing_ts: string | null; title: string | null }> | null = null
    try {
      const { data } = await client.from('tenders').select('id,closing_ts,title').abortSignal(signal)
      previous = new Map((data ?? []).map((r) => [r.id, { closing_ts: r.closing_ts, title: r.title }]))
    } catch { /* notifications are best-effort */ }
    for (let i = 0; i < rows.length; i += 100) {
      const { error: failure } = await client.from('tenders').upsert(rows.slice(i, i + 100), { onConflict: 'id' }).abortSignal(signal)
      if (failure) throw new Error('Tender upsert failed')
    }
    if (previous?.size) {
      try {
        await notifyTenderChanges(client, previous, rows)
      } catch {
        console.error('[egp] change notifications failed')
      }
    }
    // Tenders absent from the latest scan are no longer live on the portal —
    // anything not touched during this run (last_seen < scan start) is stale.
    if (scan.startedAt && failedPages === 0) {
      const { error: failure } = await client.from('tenders')
        .update({ source_available: false })
        .lt('last_seen', scan.startedAt)
        .abortSignal(signal)
      if (failure) throw new Error('Stale tender update failed')
    }
  } catch {
    error = error ? `${error}; tender database sync failed` : 'Tender database sync failed'
    console.error('[egp] tender database sync failed')
  }
  if (id === null) return
  try {
    const { error: failure } = await client.from('sync_runs').update({
      status: error ? 'error' : 'done',
      finished_at: new Date().toISOString(),
      pages_total: scan.pagesTotal,
      pages_done: scan.pagesDone,
      tenders_found: scan.tendersFound,
      error,
    }).eq('id', id).abortSignal(AbortSignal.timeout(5_000))
    if (failure) console.error('[egp] sync history update failed:', failure.code)
  } catch {
    console.error('[egp] could not finish sync history')
  }
}

// Watch-list alerts: after a sync, tenders a user follows get a notification
// when the closing date moved or the listing details changed. Mirrors the
// monitor pattern used by third-party eGP scrapers (CLOSING_DATE_CHANGED /
// TENDER_UPDATED) using our own followed_tenders + notifications tables.
const NOTIFY_CAP = 500
async function notifyTenderChanges(
  client: NonNullable<ReturnType<typeof createAdminClient>>,
  previous: Map<string, { closing_ts: string | null; title: string | null }>,
  rows: { id: string; title: string | null; closing_ts: string | null; closing_date: string | null }[],
) {
  const changed: { id: string; title: string; kind: 'closing' | 'updated'; detail: string }[] = []
  for (const row of rows) {
    const old = previous.get(row.id)
    if (!old) continue // brand-new tenders have no followers yet
    // timestamptz comes back in a different string format than toISOString()
    // (e.g. +00:00 vs .000Z) — compare instants, not strings.
    const oldTs = old.closing_ts === null ? null : Date.parse(old.closing_ts)
    const newTs = row.closing_ts === null ? null : Date.parse(row.closing_ts)
    if (oldTs !== newTs) {
      changed.push({ id: row.id, title: row.title ?? `Tender ${row.id}`, kind: 'closing', detail: `Closing date is now ${row.closing_date || 'unknown'}` })
    } else if ((old.title ?? null) !== (row.title ?? null)) {
      changed.push({ id: row.id, title: row.title ?? `Tender ${row.id}`, kind: 'updated', detail: 'The tender listing details changed on the eGP portal' })
    }
    if (changed.length >= 50) break
  }
  if (!changed.length) return

  const { data: follows } = await client.from('followed_tenders')
    .select('user_id,tender_id')
    .in('tender_id', changed.map((c) => c.id))
    .limit(5000)
  if (!follows?.length) return

  const byTender = new Map(changed.map((c) => [c.id, c]))
  const inserts: Record<string, unknown>[] = []
  const seenUsers = new Set<string>()
  for (const f of follows) {
    const key = `${f.user_id}:${f.tender_id}`
    if (seenUsers.has(key)) continue
    seenUsers.add(key)
    const change = byTender.get(f.tender_id)
    if (!change) continue
    inserts.push({
      user_id: f.user_id,
      type: change.kind === 'closing' ? 'tender.closing_changed' : 'tender.updated',
      title: change.kind === 'closing' ? `Closing date changed — ${change.title}` : `Tender updated — ${change.title}`,
      body: change.detail,
      link: `/tenders/${change.id}`,
    })
    if (inserts.length >= NOTIFY_CAP) break
  }
  if (inserts.length) {
    const { error } = await client.from('notifications').insert(inserts)
    if (error) console.error('[egp] notification insert failed:', error.code)
  }
}

async function runScan() {
  const scan = cache.scan
  scan.status = 'scanning'
  scan.pagesDone = 0
  scan.pagesTotal = 0
  scan.tendersFound = 0
  scan.startedAt = new Date().toISOString()
  scan.finishedAt = null
  scan.error = null

  const sync = startSyncRun(scan.startedAt)
  const seen = new Map<string, TenderSummary>()
  let failedPages = 0
  try {
    const first = parseIndexPage(await fetchHtml(INDEX_URL))
    if (!first.hasListingTable) throw new Error('The eGP tender index returned an unexpected page')
    scan.pagesTotal = first.maxPage
    for (const t of first.tenders) seen.set(t.id, t)
    scan.pagesDone = 1
    scan.tendersFound = seen.size

    const CONCURRENCY = 4
    let nextPage = 2
    const worker = async () => {
      while (nextPage <= scan.pagesTotal) {
        const p = nextPage++
        try {
          const page = parseIndexPage(await fetchHtml(PAGE_URL(p)))
          if (!page.hasListingTable) throw new Error('unexpected tender index page')
          for (const t of page.tenders) seen.set(t.id, t)
        } catch (e) {
          failedPages++
          console.error(`[egp] page ${p} failed:`, describeError(e))
        }
        scan.pagesDone++
        scan.tendersFound = seen.size
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCY }, worker))

    if (failedPages && cache.tenders.length) {
      const merged = new Map(cache.tenders.map((tender) => [tender.id, tender]))
      for (const tender of seen.values()) merged.set(tender.id, tender)
      cache.tenders = [...merged.values()]
    } else {
      cache.tenders = [...seen.values()]
    }
    cache.fetchedAt = Date.now()
    if (failedPages) {
      scan.status = 'error'
      scan.error = `${failedPages} tender listing page${failedPages === 1 ? '' : 's'} could not be fetched`
    } else {
      scan.status = 'done'
    }
    try {
      await syncAwards()
    } catch {
      console.error('[egp] award notice scan failed')
    }
    persistList()
  } catch (e) {
    scan.status = 'error'
    scan.error = e instanceof Error ? e.message : String(e)
    console.error('[egp] tender index scan failed:', describeError(e))
  } finally {
    scan.finishedAt = new Date().toISOString()
    try {
      await finishSyncRun(await sync, scan, [...seen.values()], failedPages)
    } catch {
      console.error('[egp] database sync failed')
    } finally {
      cache.scanningPromise = null
    }
  }
}

export function startScan(force = false): ScanState {
  if (cache.scanningPromise) return cache.scan
  if (!force && cache.fetchedAt && Date.now() - cache.fetchedAt < LIST_TTL) return cache.scan
  cache.scanningPromise = runScan()
  return cache.scan
}

// Serverless handlers must await this — work left after a response can be
// frozen before it makes progress.
export async function scanNow(force = false): Promise<ScanState> {
  startScan(force)
  const running = cache.scanningPromise
  if (running) await running
  return cache.scan
}

// Hands-free sync: a module-level interval (stored on globalThis so it survives
// HMR and is shared across route bundles) kicks off a scan whenever the cached
// list is older than AUTO_SYNC_INTERVAL. Idempotent — safe to call from every
// request handler.
const SCHEDULE_TICK = 30 * 60 * 1000 // check every 30 minutes
const gs = globalThis as unknown as { __egpScheduler?: ReturnType<typeof setInterval> }
export function ensureScheduled() {
  if (process.env.VERCEL || gs.__egpScheduler) return
  gs.__egpScheduler = setInterval(() => {
    if (cache.scanningPromise) return
    if (!cache.fetchedAt || Date.now() - cache.fetchedAt >= AUTO_SYNC_INTERVAL) startScan(true)
  }, SCHEDULE_TICK)
  // never keep a Node process alive just for the scheduler
  const timer = gs.__egpScheduler as unknown as { unref?: () => void }
  timer.unref?.()
}

if (typeof window === 'undefined') ensureScheduled()

export async function getTenderDetail(id: string): Promise<TenderDetail> {
  const hit = cache.details.get(id)
  if (hit && Date.now() - hit.at < DETAIL_TTL) return hit.data
  const data = parseDetailPage(await fetchHtml(DETAIL_URL(id)), id)
  // Backfill classification from list scan if we have it
  const inList = cache.tenders.find((t) => t.id === id)
  if (inList) {
    data.controlNumber = data.controlNumber || inList.controlNumber
    data.title = data.title || inList.title
    data.categoryCodes = inList.categoryCodes
    data.categoryNames = inList.categoryNames
    data.scope = inList.scope
    // Surface the approved budget on the summary so lists can show it too
    if (data.approvedBudget) inList.approvedBudget = data.approvedBudget
  }
  cache.details.set(id, { data, at: Date.now() })
  return data
}
