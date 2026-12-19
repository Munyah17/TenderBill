'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowLeft, BookOpen, Search } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card } from '@/components/ui'
import { glossarySearchText, glossarySlug, TENDER_GLOSSARY, type GlossaryCategory } from '@/lib/glossary'
import { cn } from '@/lib/utils'

const CATEGORIES: Array<GlossaryCategory | 'All'> = ['All', 'Portal', 'Fees & guarantees', 'Process', 'Documents', 'Compliance', 'Contract']

export function GlossaryExplorer() {
  const { configured, auth } = useAuth()
  const signedIn = configured && Boolean(auth.user)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All')

  const entries = useMemo(() => {
    const q = query.trim().toLowerCase()
    return TENDER_GLOSSARY.filter((entry) =>
      (category === 'All' || entry.category === category) &&
      (!q || glossarySearchText(entry).toLowerCase().includes(q)),
    )
  }, [category, query])

  return (
    <main className="min-h-screen bg-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-brand-700">
            <ArrowLeft className="size-4" /> Tender Bill
          </Link>
          <Link href={signedIn ? '/dashboard' : '/login'} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700">
            {signedIn ? 'Dashboard' : 'Sign in'}
          </Link>
        </div>

        <section className="rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-brand-900 px-6 py-10 text-white shadow-xl sm:px-10">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-100">
              <BookOpen className="size-3.5" /> Tender Bill glossary
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-5xl">
              Procurement terms, explained plainly
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
              Search Zimbabwe eGP and PRAZ terminology, abbreviations, fees and compliance documents.
              On tender pages, any underlined term can also be clicked for an instant explanation.
            </p>
          </div>
          <label className="mt-8 flex max-w-2xl items-center gap-3 rounded-xl bg-white px-4 py-3 text-slate-700 shadow-lg focus-within:ring-2 focus-within:ring-brand-300">
            <Search className="size-5 text-slate-400" />
            <span className="sr-only">Search glossary terms</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try SPOC, bid security, UNSPSC, ITF 263…"
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
            />
          </label>
        </section>

        <div className="mt-6 flex flex-wrap gap-2">
          {CATEGORIES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={cn(
                'rounded-full border px-3.5 py-2 text-xs font-bold transition-colors',
                category === item
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:text-brand-700',
              )}
            >
              {item}
            </button>
          ))}
        </div>

        <p className="mt-4 text-sm text-slate-500">
          {entries.length} term{entries.length === 1 ? '' : 's'}
          {query ? ` matching “${query.trim()}”` : ''}
        </p>

        <section className="mt-4 grid gap-4 md:grid-cols-2">
          {entries.map((entry) => (
            <Card key={entry.term} className="scroll-mt-24 p-5" >
              <article id={glossarySlug(entry.term)}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg font-bold text-slate-900">{entry.term}</h2>
                  <span className="shrink-0 rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-brand-700">
                    {entry.category}
                  </span>
                </div>
                {entry.aliases && entry.aliases.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {entry.aliases.slice(0, 5).map((alias) => (
                      <span key={alias} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                        {alias}
                      </span>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-sm leading-6 text-slate-600">{entry.explanation}</p>
                {entry.example && (
                  <p className="mt-3 rounded-lg border border-brand-100 bg-brand-50/70 px-3 py-2 text-xs leading-5 text-brand-900">
                    <span className="font-bold">Example:</span> {entry.example}
                  </p>
                )}
              </article>
            </Card>
          ))}
        </section>

        {entries.length === 0 && (
          <Card className="mt-4 p-8 text-center">
            <BookOpen className="mx-auto size-9 text-slate-300" />
            <h2 className="mt-3 font-bold text-slate-800">No matching term</h2>
            <p className="mt-1 text-sm text-slate-500">Try a shorter spelling, an acronym, or a related tender phrase.</p>
          </Card>
        )}
      </div>
    </main>
  )
}
