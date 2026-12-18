// Lightweight recommendation + readiness heuristics. Pure functions shared
// between the dashboard, tenders browser and detail pages.

import { OTHER_LABELS, PRIORITY_CATEGORIES } from './categories'
import { PROCUREMENT_TYPES } from './tools'
import type { TenderDetail, TenderSummary } from './types'

const CATEGORY_LABELS: Record<string, string> = {
  ...Object.fromEntries(PRIORITY_CATEGORIES.map((c) => [c.id, c.label])),
  ...OTHER_LABELS,
}

// Org business_sectors are free text, so match loosely against category
// ids/labels ("construction" hits "Construction & Works").
function sectorMatch(categoryId: string, sectors: string[]): boolean {
  const label = (CATEGORY_LABELS[categoryId] ?? categoryId).toLowerCase()
  return sectors.some((raw) => {
    const needle = raw.toLowerCase().trim()
    return Boolean(needle) && (needle === categoryId || label.includes(needle) || needle.includes(label.split(' ')[0]))
  })
}

export interface Recommendation {
  tender: TenderSummary
  score: number
}

export type TenderPrefs = { categories: string[]; types: string[]; keywords: string[] }

function typeMatch(tender: TenderSummary, typeIds: string[]): boolean {
  if (!typeIds.length) return false
  const haystack = `${tender.title} ${tender.categoryNames.join(' ')}`.toLowerCase()
  return PROCUREMENT_TYPES.some((t) => typeIds.includes(t.id) && t.keywords.test(haystack))
}

export function recommendTenders(tenders: TenderSummary[], prefs: TenderPrefs | string[], limit = 5): Recommendation[] {
  const categories = Array.isArray(prefs) ? prefs : prefs.categories
  const types = Array.isArray(prefs) ? [] : prefs.types
  const keywords = (Array.isArray(prefs) ? [] : prefs.keywords).map((k) => k.toLowerCase().trim()).filter(Boolean)
  const now = Date.now()
  return tenders
    .map((tender) => {
      let score = 0
      for (const category of tender.priorityCategories) {
        if (sectorMatch(category, categories)) score += 3
      }
      if (typeMatch(tender, types)) score += 2
      const text = `${tender.title} ${tender.procuringEntity} ${tender.categoryNames.join(' ')}`.toLowerCase()
      for (const keyword of keywords) if (text.includes(keyword)) score += 2
      if (tender.closingTs && tender.closingTs > now && tender.closingTs - now <= 14 * 86_400_000) score += 1
      if (tender.isPriority) score += 2
      return { tender, score }
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || (a.tender.closingTs ?? Infinity) - (b.tender.closingTs ?? Infinity))
    .slice(0, limit)
}

export interface BidReadiness {
  score: number // 0–100
  reasons: string[]
}

export function bidReadiness(tender: TenderDetail): BidReadiness {
  const reasons: string[] = []
  let score = 100
  const now = Date.now()

  if (tender.closingTs === null) {
    score -= 10
    reasons.push('No confirmed closing date — verify the deadline with the procuring entity.')
  } else if (tender.closingTs <= now) {
    score = 0
    reasons.push('This tender has already closed.')
  } else {
    const days = (tender.closingTs - now) / 86_400_000
    if (days < 3) {
      score -= 35
      reasons.push('Less than 3 days left — probably not enough time to prepare a compliant bid.')
    } else if (days < 7) {
      score -= 20
      reasons.push('Under a week left — start immediately and confirm submission details.')
    }
  }
  if (!tender.lineItems.length) {
    score -= 15
    reasons.push('No line items published — request the BOQ/specs before pricing.')
  }
  if (!tender.bidFormFee && !tender.spocFee) {
    score -= 5
    reasons.push('Fees not listed — confirm bid form and SPOC fees with the entity.')
  }
  if (!tender.description) {
    score -= 5
    reasons.push('No description provided — download the tender document for the full scope.')
  }
  return { score: Math.max(0, Math.min(100, score)), reasons }
}
