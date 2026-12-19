'use client'

import Link from 'next/link'
import { HelpCircle } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GLOSSARY_PATTERN, glossaryEntryFor, glossarySlug } from '@/lib/glossary'
import { cn } from '@/lib/utils'

const PANEL_WIDTH = 288

export function TermTip({
  term,
  children,
  className,
  subtle = false,
}: {
  term: string
  children?: ReactNode
  className?: string
  subtle?: boolean
}) {
  const entry = glossaryEntryFor(term)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({ top: 0, left: 0, above: false })
  const rootRef = useRef<HTMLSpanElement>(null)
  const panelRef = useRef<HTMLSpanElement>(null)
  const closeTimer = useRef<number | null>(null)

  const place = useCallback(() => {
    const rect = rootRef.current?.getBoundingClientRect()
    if (!rect) return
    const above = rect.bottom + 220 > window.innerHeight && rect.top > 220
    setPosition({
      top: above ? rect.top - 8 : rect.bottom + 8,
      left: Math.min(Math.max(12, rect.left + rect.width / 2 - PANEL_WIDTH / 2), window.innerWidth - PANEL_WIDTH - 12),
      above,
    })
  }, [])

  const cancelClose = useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current)
    closeTimer.current = null
  }, [])

  const scheduleClose = useCallback(() => {
    cancelClose()
    closeTimer.current = window.setTimeout(() => setOpen(false), 140)
  }, [cancelClose])

  const show = useCallback(() => {
    cancelClose()
    place()
    setOpen(true)
  }, [cancelClose, place])

  useLayoutEffect(() => {
    if (open) place()
  }, [open, place])

  useEffect(() => {
    if (!open) return
    const reposition = () => place()
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, place])

  useEffect(() => () => cancelClose(), [cancelClose])

  if (!entry) return <>{children ?? term}</>

  return (
    <span
      ref={rootRef}
      className={cn('inline-flex items-baseline', className)}
      onMouseEnter={show}
      onMouseLeave={scheduleClose}
      onFocus={show}
      onBlur={scheduleClose}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Explain ${entry.term}`}
        onClick={() => (open ? setOpen(false) : show())}
        className={cn(
          'inline-flex items-baseline gap-1 rounded-sm text-left font-medium underline decoration-dotted decoration-2 underline-offset-4 transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
          subtle ? 'text-inherit decoration-slate-400 hover:text-brand-700 hover:decoration-brand-500' : 'text-brand-800 decoration-brand-400 hover:text-brand-700 hover:decoration-brand-600',
        )}
      >
        <span>{children ?? entry.term}</span>
        <HelpCircle className="size-3 shrink-0 self-center opacity-70" aria-hidden="true" />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <span
          ref={panelRef}
          role="tooltip"
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
          className="fixed z-[80] block w-72 rounded-xl border border-slate-700 bg-slate-950 p-3 text-left text-slate-200 shadow-2xl shadow-slate-950/30"
          style={{
            top: position.top,
            left: position.left,
            transform: position.above ? 'translateY(-100%)' : undefined,
          }}
        >
          <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-brand-300">{entry.category}</span>
          <span className="mt-1 block text-sm font-bold text-white">{entry.term}</span>
          <span className="mt-1.5 block text-xs leading-5 text-slate-300">{entry.explanation}</span>
          {entry.example && <span className="mt-2 block rounded-lg bg-white/5 px-2.5 py-2 text-[11px] leading-4 text-slate-300">{entry.example}</span>}
          <Link href={`/glossary#${glossarySlug(entry.term)}`} onClick={() => setOpen(false)}
            className="mt-2.5 inline-flex text-xs font-semibold text-brand-300 hover:text-brand-200 hover:underline">
            Open full glossary
          </Link>
        </span>,
        document.body,
      )}
    </span>
  )
}

export function ExplainedText({ text, className }: { text: string; className?: string }) {
  const parts: ReactNode[] = []
  let last = 0
  let index = 0
  GLOSSARY_PATTERN.lastIndex = 0
  for (const match of text.matchAll(GLOSSARY_PATTERN)) {
    const matchIndex = match.index ?? 0
    if (matchIndex < last) continue
    const entry = glossaryEntryFor(match[0])
    if (!entry) continue
    if (matchIndex > last) parts.push(text.slice(last, matchIndex))
    parts.push(<TermTip key={`${entry.term}-${matchIndex}-${index++}`} term={entry.term}>{match[0]}</TermTip>)
    last = matchIndex + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return <span className={className}>{parts}</span>
}
