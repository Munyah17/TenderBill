'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ChevronLeft, ChevronRight } from 'lucide-react'
import type { HeroBanner } from '@/lib/workspace'
import { cn } from '@/lib/utils'

const FALLBACK_SLIDE: Pick<HeroBanner, 'id' | 'eyebrow' | 'title' | 'subtitle' | 'image_url' | 'image_alt'> = {
  id: 'default-tenderpreneur',
  eyebrow: '',
  title: 'Find tenders. Win bids.',
  subtitle: 'Tenderpreneur scans every live eGP opportunity, explains it in plain language and prepares the bid documents — so your team can move from notice to submission faster.',
  image_url: null,
  image_alt: '',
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
  const slides = (banners.length ? banners : [FALLBACK_SLIDE as HeroBanner]).slice(0, 10)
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
        const isFallback = slide.id === FALLBACK_SLIDE.id
        const primary = isFallback
          ? signedIn
            ? { label: 'Open your dashboard', href: '/dashboard' }
            : { label: 'Start bidding', href: '/register' }
          : slide.primary_label && slide.primary_href
            ? { label: slide.primary_label, href: slide.primary_href }
            : null
        const secondary = isFallback
          ? { label: 'Browse live tenders', href: '/tenders' }
          : slide.secondary_label && slide.secondary_href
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

            <div className="relative z-10 flex h-full max-w-2xl flex-col justify-center px-5 pb-10 pt-4 sm:px-10 sm:py-8 lg:max-w-4xl">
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
              {isFallback ? (
                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-brand-50/80 sm:mt-8">
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Live eGP feed</span>
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Plain-language guides</span>
                  <span className="inline-flex items-center gap-2"><Check className="size-4 text-brand-300" /> Bid packages</span>
                </div>
              ) : null}
            </div>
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
