'use client'

import {
  Cctv, Code2, Laptop, Network, Satellite, Sun, Wrench, Tag, Loader2,
} from 'lucide-react'
import { OTHER_LABELS, PRIORITY_CATEGORIES } from '@/lib/categories'
import { cn } from '@/lib/utils'

export const CATEGORY_ICONS: Record<string, typeof Code2> = {
  software: Code2,
  computers: Laptop,
  cctv: Cctv,
  gps: Satellite,
  solar: Sun,
  networking: Network,
  maintenance: Wrench,
}

export function categoryLabel(id: string): string {
  return PRIORITY_CATEGORIES.find((c) => c.id === id)?.label ?? OTHER_LABELS[id] ?? id
}

export function CategoryBadge({ id, small }: { id: string; small?: boolean }) {
  const Icon = CATEGORY_ICONS[id]
  const label = categoryLabel(id)
  const isPriority = Boolean(Icon)
  return (
    <span
      title={label}
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap',
        small ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs',
        isPriority ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-600',
      )}
    >
      {Icon ? <Icon className={small ? 'w-3 h-3' : 'w-3.5 h-3.5'} /> : <Tag className={small ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
      {small ? label.split(' ')[0] : label}
    </span>
  )
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-slate-500 text-sm">
      <Loader2 className="w-4 h-4 animate-spin" />
      {label ?? 'Loading…'}
    </div>
  )
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('bg-white rounded-xl border border-slate-200 shadow-sm', className)}>{children}</div>
}

export function StatCard({
  label, value, sub, accent,
}: { label: string; value: React.ReactNode; sub?: string; accent?: boolean }) {
  return (
    <Card className="p-4">
      <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</div>
      <div className={cn('text-2xl font-bold mt-1', accent ? 'text-brand-700' : 'text-slate-900')}>{value}</div>
      {sub && <div className="text-xs text-slate-500 mt-1">{sub}</div>}
    </Card>
  )
}
