import 'server-only'

// USD/ZWG (ZiG) interbank rate — best effort.
// Primary source: scrape the RBZ exchange-rates page (frequently captcha-gated;
// may work from local Zimbabwe IPs). Fallback: FX_USD_ZWG env var for a manual
// rate. Cached 6 hours so failures don't hammer the source.

const TTL = 6 * 3_600_000
const RBZ_URL = 'https://www.rbz.co.zw/index.php/research/markets/exchange-rates'

export type FxRate = {
  usdZwg: number | null
  source: 'rbz' | 'env' | 'unavailable'
  fetchedAt: string
  note: string | null
}

let cache: { at: number; data: FxRate } | null = null

async function fetchRbz(): Promise<number | null> {
  try {
    const res = await fetch(RBZ_URL, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Tenderpreneur/1.0' },
      signal: AbortSignal.timeout(15_000),
      next: { revalidate: 0 },
    })
    if (!res.ok) return null
    const html = await res.text()
    const idx = html.search(/UNITED STATES DOLLAR|US DOLLAR|USD/i)
    if (idx < 0) return null
    const slice = html.slice(idx, idx + 500).replace(/<[^>]+>/g, ' ')
    const match = slice.match(/(\d{1,4}\.\d{2,4})/)
    const rate = match ? parseFloat(match[1]) : NaN
    return Number.isFinite(rate) && rate > 1 && rate < 10_000 ? rate : null
  } catch {
    return null
  }
}

export async function getFxRate(): Promise<FxRate> {
  if (cache && Date.now() - cache.at < TTL) return cache.data

  const rbz = await fetchRbz()
  const envRate = process.env.FX_USD_ZWG ? parseFloat(process.env.FX_USD_ZWG) : null

  const data: FxRate = rbz
    ? { usdZwg: rbz, source: 'rbz', fetchedAt: new Date().toISOString(), note: null }
    : envRate && Number.isFinite(envRate) && envRate > 0
      ? {
          usdZwg: envRate, source: 'env', fetchedAt: new Date().toISOString(),
          note: 'Manual rate from FX_USD_ZWG — the RBZ page is bot-protected, update this periodically',
        }
      : {
          usdZwg: null, source: 'unavailable', fetchedAt: new Date().toISOString(),
          note: 'Could not read the RBZ interbank rate (the site is bot-protected). Set FX_USD_ZWG in .env.local to pin it manually.',
        }

  cache = { at: Date.now(), data }
  return data
}
