'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { HeroBanner } from '@/lib/workspace'
import { cn } from '@/lib/utils'

const FALLBACK_SLIDES = [
  {
    id: 'default-main',
    eyebrow: 'Tenderpreneur · Zimbabwe eGP',
    title: 'Find tenders. Win bids.',
    subtitle: 'Tenderpreneur scans every live eGP opportunity, explains it in plain language and prepares the bid documents — so your team can move from notice to submission faster.',
    primary_label: '',
    primary_href: '',
    secondary_label: 'Browse live tenders',
    secondary_href: '/tenders',
    image_url: null,
    image_alt: '',
  },
  {
    id: 'default-live',
    eyebrow: 'Live from eGP',
    title: 'Every open tender, indexed.',
    subtitle: 'The full public index from egp.praz.org.zw — scanned automatically, searchable in seconds, with closing-date countdowns on every listing.',
    primary_label: 'View live tenders',
    primary_href: '/tenders',
    secondary_label: '',
    secondary_href: '',
    image_url: null,
    image_alt: '',
  },
  {
    id: 'default-pack',
    eyebrow: 'Pro workflow',
    title: 'Bid packages, ready.',
    subtitle: 'Generate the submission letter, pricing schedule, compliance sheet and declarations as one ZIP — pre-filled from your company profile.',
    primary_label: 'See Pro tools',
    primary_href: '/upgrade',
    secondary_label: '',
    secondary_href: '',
    image_url: null,
    image_alt: '',
  },
  {
    id: 'default-guides',
    eyebrow: 'Plain language',
    title: 'Tenders, translated.',
    subtitle: 'Jargon busters and step-by-step application guides turn dense tender notices into clear instructions — no procurement background needed.',
    primary_label: 'Browse the glossary',
    primary_href: '/glossary',
    secondary_label: 'View live tenders',
    secondary_href: '/tenders',
    image_url: null,
    image_alt: '',
  },
  {
    id: 'default-vault',
    eyebrow: 'Compliance vault',
    title: 'Your certificates, always current.',
    subtitle: 'ZIMRA ITF263, NSSA and PRAZ certificates in one place with expiry tracking — ready to attach to any bid.',
    primary_label: 'Create a free account',
    primary_href: '/register',
    secondary_label: '',
    secondary_href: '',
    image_url: null,
    image_alt: '',
  },
] as HeroBanner[]

// The subject's world is procurement paperwork — the fallback hero shows the
// artifact the product actually produces: a filled bid submission sheet.
function BidSheet() {
  const rows: Array<[string, string, string]> = [
    ['Property mgmt software licence', '1', '4 800.00'],
    ['Implementation & data migration', '1', '1 200.00'],
    ['Training (3 sessions)', '3', '450.00'],
    ['Support — 12 months', '12', '150.00'],
  ]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -right-14 top-1/2 hidden w-52 -translate-y-1/2 lg:block xl:right-6">
      <div className="absolute -left-12 top-10 h-60 w-44 -rotate-6 rounded-[4px] border border-white/15 bg-white/10" />
      <div className="relative h-72 w-52 rotate-3 rounded-[4px] bg-[#fdfcf7] p-4 shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <span className="flex items-center gap-1.5">
            <span className="grid size-3.5 place-items-center rounded-[3px] bg-emerald-700 text-[7px] font-black text-white">T</span>
            <span className="text-[7px] font-bold tracking-wide text-slate-600">TENDERPRENEUR</span>
          </span>
          <span className="text-[6px] font-medium text-slate-400">BID PACK · 1/4</span>
        </div>
        <p className="mt-2.5 text-[11px] font-extrabold tracking-tight text-slate-900">Bid Submission Sheet</p>
        <div className="mt-1.5 space-y-1 text-[7px] leading-none text-slate-500">
          <p className="flex justify-between"><span>Tender ref.</span><span className="font-semibold text-slate-700">GMB/DOM.35/08/26</span></p>
          <p className="flex justify-between"><span>PRAZ category</span><span className="font-semibold text-slate-700">SS002</span></p>
          <p className="flex justify-between"><span>Bid validity</span><span className="font-semibold text-slate-700">60 days</span></p>
        </div>
        <table className="mt-2.5 w-full border-collapse text-[7px] leading-tight text-slate-600">
          <thead>
            <tr className="border-y border-slate-200 text-left text-[6px] font-semibold text-slate-400">
              <th className="py-1 pr-1 font-semibold">Description</th>
              <th className="py-1 pr-1 text-right font-semibold">Qty</th>
              <th className="py-1 text-right font-semibold">Total US$</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([item, qty, total]) => (
              <tr key={item} className="border-b border-slate-100">
                <td className="py-1 pr-1">{item}</td>
                <td className="py-1 pr-1 text-right tabular-nums">{qty}</td>
                <td className="py-1 text-right tabular-nums">{total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1.5 flex justify-between text-[7px] font-bold text-slate-800">
          <span>Total (incl. VAT)</span><span className="tabular-nums">8 670.00</span>
        </p>
        <div className="absolute bottom-3 right-3 grid size-14 -rotate-12 place-items-center rounded-full border-2 border-emerald-600/70 text-center">
          <span className="text-[6px] font-extrabold uppercase leading-tight tracking-wide text-emerald-700">Ready to<br />submit</span>
        </div>
      </div>
    </div>
  )
}

function slideHref(href: string) {
  return href.startsWith('https://') || href.startsWith('#') ? 'a' : Link
}

function SlideLink({ href, children, secondary = false }: { href: string; children: React.ReactNode; secondary?: boolean }) {
  const Component = slideHref(href) as typeof Link
  return (
    <Component
      href={href}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-5 py-3 text-sm font-bold transition-colors',
        secondary
          ? 'border border-white/30 text-white hover:bg-white/10'
          : 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/20 hover:bg-amber-300',
      )}
    >
      {children}
    </Component>
  )
}

export function HeroSlider({ banners, signedIn }: { banners: HeroBanner[]; signedIn: boolean }) {
  const slides = (banners.length ? banners : FALLBACK_SLIDES).slice(0, 5)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const touchStartX = useRef<number | null>(null)
  const active = Math.min(index, slides.length - 1)

  const goTo = useCallback((nextIndex: number) => {
    setIndex(((nextIndex % slides.length) + slides.length) % slides.length)
  }, [slides.length])
  const next = useCallback(() => goTo(active + 1), [active, goTo])
  const previous = useCallback(() => goTo(active - 1), [active, goTo])

  useEffect(() => {
    if (slides.length < 2 || paused) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(next, 7000)
    return () => window.clearInterval(timer)
  }, [next, paused, slides.length])

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Tenderpreneur announcements"
      aria-live="polite"
      tabIndex={0}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') next()
        if (event.key === 'ArrowLeft') previous()
      }}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0]?.clientX ?? null
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current
        touchStartX.current = null
        if (start === null) return
        const delta = (event.changedTouches[0]?.clientX ?? start) - start
        if (Math.abs(delta) < 45) return
        if (delta < 0) next()
        else previous()
      }}
      className="relative isolate grid min-h-[240px] overflow-hidden rounded-[2rem] bg-[#073b32] text-white outline-none focus-visible:ring-4 focus-visible:ring-brand-300/50 lg:min-h-[380px]"
    >
      {slides.map((slide, slideIndex) => {
        const isActive = slideIndex === active
        const isMain = slide.id === 'default-main'
        const primary = isMain
          ? signedIn
            ? { label: 'Open your dashboard', href: '/dashboard' }
            : { label: 'Start bidding', href: '/register' }
          : slide.primary_label && slide.primary_href
            ? { label: slide.primary_label, href: slide.primary_href }
            : null
        const secondary = slide.secondary_label && slide.secondary_href
          ? { label: slide.secondary_label, href: slide.secondary_href }
          : null
        const Title = isActive ? 'h1' : 'h2'

        return (
          <article
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`Slide ${slideIndex + 1} of ${slides.length}`}
            aria-hidden={!isActive}
            className={cn(
              'relative col-start-1 row-start-1 transition-opacity duration-700 ease-out',
              isActive ? 'z-10 opacity-100' : 'pointer-events-none -z-10 opacity-0',
            )}
          >
            {slide.image_url ? (
              <>
                <img
                  src={slide.image_url}
                  alt={slide.image_alt || slide.title}
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(3,31,27,0.96)_0%,rgba(7,59,50,0.9)_45%,rgba(7,59,50,0.45)_100%)]" />
              </>
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_78%_18%,rgba(52,211,153,0.24),transparent_28%),radial-gradient(circle_at_92%_82%,rgba(16,185,129,0.18),transparent_34%),linear-gradient(115deg,rgba(3,31,27,0.98),rgba(7,59,50,0.9))]" />
            )}

            <div className={cn('relative z-10 flex h-full max-w-2xl flex-col justify-center px-5 pb-10 pt-4 sm:px-10 sm:py-8', isMain ? 'lg:max-w-[62%] xl:max-w-[56%]' : 'lg:max-w-4xl')}>
              {slide.eyebrow ? (
                <p className="text-xs font-bold uppercase tracking-[0.28em] text-brand-200">{slide.eyebrow}</p>
              ) : null}
              <Title className="mt-2 whitespace-pre-line text-2xl font-extrabold leading-[1.08] tracking-tight sm:mt-5 sm:text-5xl xl:text-6xl">
                {slide.title}
              </Title>
              {slide.subtitle ? (
                <p className="mt-2.5 max-w-lg text-sm leading-6 text-brand-50/85 line-clamp-3 sm:mt-5 sm:text-base sm:leading-7 sm:line-clamp-none">{slide.subtitle}</p>
              ) : null}
              {primary || secondary ? (
                <div className="mt-5 flex flex-wrap gap-3 sm:mt-8">
                  {primary ? (
                    <SlideLink href={primary.href}>
                      {primary.label} <ArrowRight className="size-4" />
                    </SlideLink>
                  ) : null}
                  {secondary ? <SlideLink href={secondary.href} secondary>{secondary.label}</SlideLink> : null}
                </div>
              ) : null}
              {isMain ? (
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-brand-50/80 sm:mt-8">
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Live eGP feed</span>
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Plain-language guides</span>
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Bid packages</span>
                </div>
              ) : null}
            </div>
            {isMain && !slide.image_url ? <BidSheet /> : null}
          </article>
        )
      })}

      {slides.length > 1 ? (
        <>
          <div className="absolute bottom-5 left-5 z-20 flex items-center gap-2 sm:left-10" aria-label="Choose hero slide">
            {slides.map((slide, slideIndex) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Go to slide ${slideIndex + 1}`}
                aria-current={slideIndex === active}
                onClick={() => goTo(slideIndex)}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  slideIndex === active ? 'w-7 bg-amber-400' : 'w-1.5 bg-white/30 hover:bg-white/60',
                )}
              />
            ))}
          </div>
          <div className="absolute bottom-5 right-6 z-20 flex gap-2">
            <button
              type="button"
              aria-label="Previous slide"
              onClick={previous}
              className="rounded-full border border-white/20 bg-black/20 p-2 text-white backdrop-blur transition-colors hover:bg-white/15"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next slide"
              onClick={next}
              className="rounded-full border border-white/20 bg-black/20 p-2 text-white backdrop-blur transition-colors hover:bg-white/15"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
