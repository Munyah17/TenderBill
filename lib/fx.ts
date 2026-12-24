import 'server-only'

// USD/ZWG (ZiG) rate — best effort, multi-source.
//
// RBZ's exchange-rates page is captcha/bot-protected from most hosts, so the
// chain falls back through two free JSON FX APIs and a scrape of CBZ Bank's
// published rates before giving up. FX_USD_ZWG pins the rate manually; every
// result names and links its source. Cached 6 hours so failures don't hammer
// upstreams.

const TTL = 6 * 3_600_000
const RBZ_URL = 'https://www.rbz.co.zw/index.php/research/markets/exchange-rates'
const ER_API_URL = 'https://open.er-api.com/v6/latest/USD'
const CURRENCY_API_URL = 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json'

export type FxSource = 'rbz' | 'er-api' | 'currency-api' | 'env' | 'unavailable'

export type FxRate = {
  usdZwg: number | null
  source: FxSource
  /** Human-readable citation, e.g. "CBZ Bank forex rates" */
  sourceName: string | null
  /** Link users can open to verify the rate */
  sourceUrl: string | null
  fetchedAt: string
  note: string | null
}

let cache: { at: number; data: FxRate } | null = null

// ZiG has traded ~25–30 since launch; wildly out-of-range values mean the
// parser grabbed the wrong number, not a real rate.
function sane(rate: unknown): number | null {
  const n = typeof rate === 'string' ? parseFloat(rate) : rate
  return typeof n === 'number' && Number.isFinite(n) && n > 5 && n < 5_000 ? n : null
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'

async function fetchRbz(): Promise<number | null> {
  try {
    const res = await fetch(RBZ_URL, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 0 },
    })
    if (!res.ok) return null
    const html = await res.text()
    const idx = html.search(/UNITED STATES DOLLAR|US DOLLAR|USD/i)
    if (idx < 0) return null
    const slice = html.slice(idx, idx + 500).replace(/<[^>]+>/g, ' ')
    const match = slice.match(/(\d{1,4}\.\d{2,4})/)
    return match ? sane(match[1]) : null
  } catch {
    return null
  }
}

async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000), next: { revalidate: 0 } })
    if (!res.ok) return null
    return (await res.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

// open.er-api.com — free daily FX API; carries ZWG since the ZiG launch.
async function fetchErApi(): Promise<number | null> {
  const data = await fetchJson(ER_API_URL)
  if (!data || data.result !== 'success') return null
  const rates = data.rates as Record<string, unknown> | undefined
  return sane(rates?.ZWG)
}

// fawazahmed0/exchange-api served over jsDelivr — second independent JSON feed.
async function fetchCurrencyApi(): Promise<number | null> {
  const data = await fetchJson(CURRENCY_API_URL)
  const usd = data?.usd as Record<string, unknown> | undefined
  return sane(usd?.zwg)
}

// Note: Zimbabwean banks (CBZ, FBC, ZB, NMB) were evaluated as scrape sources —
// their pages either TLS-fingerprint and 403 non-browser fetchers, or don't
// publish machine-readable USD/ZWG rates.

type Source = {
  id: FxSource
  name: string
  url: string
  fetch: () => Promise<number | null>
}

const SOURCES: Source[] = [
  { id: 'rbz', name: 'RBZ interbank', url: 'https://www.rbz.co.zw', fetch: fetchRbz },
  { id: 'er-api', name: 'ExchangeRate-API', url: 'https://www.exchangerate-api.com', fetch: fetchErApi },
  { id: 'currency-api', name: 'Fawaz Currency API', url: 'https://github.com/fawazahmed0/exchange-api', fetch: fetchCurrencyApi },
]

export async function getFxRate(): Promise<FxRate> {
  if (cache && Date.now() - cache.at < TTL) return cache.data

  let data: FxRate | null = null
  for (const source of SOURCES) {
    const rate = await source.fetch()
    if (rate !== null) {
      data = {
        usdZwg: rate,
        source: source.id,
        sourceName: source.name,
        sourceUrl: source.url,
        fetchedAt: new Date().toISOString(),
        note: source.id === 'rbz' ? null : `RBZ is bot-protected — rate via ${source.name}`,
      }
      break
    }
  }

  if (!data) {
    const envRate = sane(process.env.FX_USD_ZWG ?? null)
    data = envRate
      ? {
          usdZwg: envRate, source: 'env', sourceName: 'Manual override', sourceUrl: null,
          fetchedAt: new Date().toISOString(),
          note: 'Manual rate from FX_USD_ZWG — all live sources are unreachable; update this periodically',
        }
      : {
          usdZwg: null, source: 'unavailable', sourceName: null, sourceUrl: 'https://www.rbz.co.zw',
          fetchedAt: new Date().toISOString(),
          note: 'Could not read the USD/ZWG rate from RBZ or any fallback FX API. Set FX_USD_ZWG in .env.local to pin it manually.',
        }
  }

  cache = { at: Date.now(), data }
  return data
}
