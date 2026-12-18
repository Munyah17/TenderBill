export function timeUntil(ts: number | null): { label: string; urgent: boolean; closed: boolean } {
  if (!ts) return { label: '—', urgent: false, closed: false }
  const diff = ts - Date.now()
  if (diff <= 0) return { label: 'Closed', urgent: false, closed: true }
  const days = Math.floor(diff / 86_400_000)
  const hours = Math.floor((diff % 86_400_000) / 3_600_000)
  if (days > 30) return { label: `${Math.floor(days / 30)}mo ${days % 30}d`, urgent: false, closed: false }
  if (days > 0) return { label: `${days}d ${hours}h`, urgent: days <= 7, closed: false }
  const mins = Math.floor((diff % 3_600_000) / 60_000)
  return { label: `${hours}h ${mins}m`, urgent: true, closed: false }
}

export function fmtDateTime(s: string): string {
  return s || '—'
}

export const money = (n: number, currency = 'USD') =>
  `${currency} ${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
