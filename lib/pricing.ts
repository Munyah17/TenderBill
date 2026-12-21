import { MANAGED_MONTHLY_CAP } from '@/lib/permissions'

// Single source of truth for plan pricing — landing, upgrade, the managed
// services agreement and API copy all read from here. Reprice in one place.
export const PRICING = {
  /** Once-off fee for a Free-plan private tender listing (paid plans post free) */
  listingFeeOnceOff: 20,
  pro: { monthly: 19 },
  platinum: { monthly: 50, successFeePct: '~3%', monthlyCap: MANAGED_MONTHLY_CAP },
  enterprise: { perUserMonthly: 10, setupOnceOff: 150, includedStaff: 100 },
} as const

export const usd = (n: number) => `$${n.toLocaleString('en-US')}`
