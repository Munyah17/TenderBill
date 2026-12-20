'use client'

import Link from 'next/link'
import { useState } from 'react'
import {
  ArrowRight, BookOpen, Building2, Check, Crown, FileCheck2, FileText, Gavel, Handshake, Landmark,
  LayoutDashboard, Megaphone, Menu, Radar, ShieldCheck, Store, Users, X,
} from 'lucide-react'
import { HeroSlider } from '@/components/hero-slider'
import { LandingTenders } from '@/components/landing-tenders'
import { useAuth } from '@/components/auth-provider'
import type { HeroBanner } from '@/lib/workspace'

const FEATURES = [
  {
    icon: Radar,
    title: 'eGP Auto-Scanner',
    text: 'Every live tender on egp.praz.org.zw, refreshed automatically every 48 hours — never miss a closing date again.',
  },
  {
    icon: BookOpen,
    title: 'Plain-Language Guides',
    text: 'Jargon busters and step-by-step "how to apply" cards turn dense tender notices into clear instructions.',
  },
  {
    icon: FileCheck2,
    title: '4-Step Bid Pack Generator',
    text: 'Generate a ready-to-submit bid document from your company profile — cover letter, pricing, compliance and declarations.',
  },
  {
    icon: Megaphone,
    title: 'Private Tender Listings',
    text: 'Buyers post tenders directly on Tender Bill ($20 once-off on Free, free on paid plans) — separate from official eGP tenders, reviewed before going live.',
  },
  {
    icon: ShieldCheck,
    title: 'Compliance Vault',
    text: 'Keep ZIMRA ITF263, NSSA and PRAZ certificates in one place with expiry tracking, ready to attach to any bid.',
  },
  {
    icon: Users,
    title: 'Team RBAC',
    text: 'Owners, bid managers, finance, compliance and vendors — every teammate sees exactly what they should.',
  },
]

const AUDIENCES = [
  { icon: Store, title: 'Suppliers & SMEs', text: 'Find tenders in your sector and bid with confidence — no procurement background needed.' },
  { icon: Building2, title: 'Organisations', text: 'Coordinate your whole bid team, documents and approvals in one workspace.' },
  { icon: Landmark, title: 'PRAZ / eGP Officers', text: 'Review and publish private listings with a clear audit trail for every decision.' },
  { icon: Gavel, title: 'Tender Vendors', text: 'Post your own procurement opportunities and reach verified Zimbabwean suppliers.' },
]

export function Landing({ banners }: { banners: HeroBanner[] }) {
  const { configured, auth } = useAuth()
  const signedIn = configured && Boolean(auth.user)
  const [menuOpen, setMenuOpen] = useState(false)

  const navLinks = [
    { href: '#tenders', label: 'Live Tenders' },
    { href: '#features', label: 'Features' },
    { href: '/glossary', label: 'Glossary' },
    { href: '#audiences', label: "Who it's for" },
    { href: '#pricing', label: 'Pricing' },
  ]

  return (
    <div className="min-h-full bg-white">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <span className="font-bold text-slate-900">Tender Bill</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} className="hover:text-brand-700">{l.label}</a>
            ))}
          </nav>
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            {signedIn ? (
              <Link href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 transition-colors">
                <LayoutDashboard className="w-4 h-4" /> Dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="hidden sm:inline text-sm font-semibold text-slate-600 hover:text-brand-700">
                  Sign in
                </Link>
                <Link href="/register"
                  className="rounded-lg bg-brand-600 px-3.5 sm:px-4 py-2 text-sm font-bold text-white hover:bg-brand-700 transition-colors">
                  Get started
                </Link>
              </>
            )}
            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
              className="md:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            >
              {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="md:hidden border-t border-slate-100 px-6 sm:px-8 py-3 flex flex-col gap-1 text-sm font-medium text-slate-700">
            {navLinks.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setMenuOpen(false)}
                className="rounded-lg px-2 py-2.5 hover:bg-slate-50 hover:text-brand-700">
                {l.label}
              </a>
            ))}
            {!signedIn && (
              <Link href="/login" onClick={() => setMenuOpen(false)}
                className="rounded-lg px-2 py-2.5 hover:bg-slate-50 hover:text-brand-700 sm:hidden">
                Sign in
              </Link>
            )}
          </nav>
        )}
      </header>

      {/* Hero */}
      <section className="px-4 pt-6 sm:px-6">
        <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
          <HeroSlider banners={banners} signedIn={signedIn} />

          <div className="grid gap-4">
            <a href="#tenders" className="group relative isolate overflow-hidden rounded-[1.75rem] bg-[#102f2a] p-6 text-white">
              <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_85%_15%,rgba(251,191,36,0.18),transparent_30%),linear-gradient(135deg,rgba(6,44,38,0.95),rgba(16,47,42,0.92))]" />
              <Radar className="absolute -right-5 -top-5 -z-10 size-36 text-brand-300/15" />
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-200">Live from eGP</p>
              <h2 className="mt-3 text-2xl font-extrabold">Every open tender.</h2>
              <p className="mt-2 text-sm leading-6 text-brand-50/75">The full public index, scanned automatically and searchable in seconds.</p>
              <span className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors group-hover:bg-amber-300">
                View live tenders <ArrowRight className="size-3.5" />
              </span>
            </a>
            <Link href="/upgrade" className="group relative isolate overflow-hidden rounded-[1.75rem] bg-[#0c3d34] p-6 text-white">
              <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_80%_20%,rgba(52,211,153,0.22),transparent_32%),linear-gradient(135deg,rgba(6,44,38,0.96),rgba(12,61,52,0.9))]" />
              <FileCheck2 className="absolute -bottom-7 -right-4 -z-10 size-36 text-brand-200/15" />
              <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-brand-200">Pro workflow</p>
              <h2 className="mt-3 text-2xl font-extrabold">Bid packages, ready.</h2>
              <p className="mt-2 text-sm leading-6 text-brand-50/75">Generate the letter, pricing schedule, declarations and checklist as one ZIP.</p>
              <span className="mt-6 inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 transition-colors group-hover:bg-amber-300">
                See Pro tools <ArrowRight className="size-3.5" />
              </span>
            </Link>
          </div>
        </div>
      </section>

      {/* Live tenders preview */}
      <section id="tenders" className="max-w-6xl mx-auto px-6 sm:px-8 py-16 scroll-mt-20">
        <div className="flex items-end justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Live tenders right now</h2>
            <p className="mt-1 text-sm text-slate-500">
              Real opportunities pulled straight from the eGP portal and private listings.
            </p>
          </div>
        </div>
        <div className="mt-8">
          <LandingTenders />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="max-w-6xl mx-auto px-6 sm:px-8 py-16 scroll-mt-20">
        <h2 className="text-2xl font-bold text-slate-900">Everything you need to bid</h2>
        <p className="mt-1 text-sm text-slate-500">From discovery to submission, in one workspace.</p>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-slate-200 p-5 hover:border-brand-300 hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-brand-50 flex items-center justify-center mb-3">
                <f.icon className="w-5 h-5 text-brand-700" />
              </div>
              <div className="font-semibold text-slate-800">{f.title}</div>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Built for */}
      <section id="audiences" className="bg-slate-50 border-y border-slate-200 scroll-mt-20">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 py-16">
          <h2 className="text-2xl font-bold text-slate-900">Built for</h2>
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {AUDIENCES.map((a) => (
              <div key={a.title} className="rounded-xl bg-white border border-slate-200 p-5">
                <a.icon className="w-6 h-6 text-brand-600 mb-3" />
                <div className="font-semibold text-slate-800 text-sm">{a.title}</div>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">{a.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="max-w-6xl mx-auto px-6 sm:px-8 py-16 scroll-mt-20">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900">Simple pricing</h2>
          <p className="mt-1 text-sm text-slate-500">
            Free forever for discovery and guidance. Go Pro when you want the paperwork done for you.
          </p>
        </div>
        <div className="mt-10 grid sm:grid-cols-2 xl:grid-cols-4 gap-6 max-w-6xl mx-auto">
          <div className="flex flex-col rounded-xl border border-slate-200 p-6">
            <div className="text-sm font-semibold text-slate-500 uppercase tracking-wide">Free</div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$0</span>
              <span className="text-sm text-slate-500">/ forever</span>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Browse every live eGP tender + private listings',
                'Plain-language summaries & jargon buster',
                'Step-by-step "how to apply" guides',
                'Document checklist — you assemble the pack',
                'My Bids tracking & compliance vault',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            <Link href="/register"
              className="mt-6 block rounded-lg border border-slate-300 py-2.5 text-center text-sm font-bold text-slate-700 hover:bg-slate-50 transition-colors">
              Start free
            </Link>
          </div>
          <div className="flex flex-col rounded-xl border-2 border-brand-500 p-6 relative">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-600 px-3 py-0.5 text-xs font-bold text-white">
              RECOMMENDED
            </span>
            <div className="text-sm font-semibold text-brand-700 uppercase tracking-wide flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-500" /> Pro
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$10</span>
              <span className="text-sm text-slate-500">/ month</span>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Everything in Free',
                'Auto-generated, ready-to-submit bid documents',
                'Pre-filled letter, pricing & declarations',
                'Smart validation — no wrong figures submitted',
                'Print / PDF / Word export in one click',
                'Store & download compliance files on file',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-brand-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            <Link href="/upgrade"
              className="mt-6 block rounded-lg bg-brand-600 py-2.5 text-center text-sm font-bold text-white hover:bg-brand-700 transition-colors">
              Upgrade to Pro
            </Link>
          </div>
          <div className="flex flex-col rounded-xl border-2 border-amber-400 p-6 relative">
            <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-amber-500 px-3 py-0.5 text-xs font-bold text-white whitespace-nowrap">
              DONE-FOR-YOU
            </span>
            <div className="text-sm font-semibold text-amber-700 uppercase tracking-wide flex items-center gap-1.5">
              <Handshake className="w-4 h-4" /> Platinum
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$50</span>
              <span className="text-sm text-slate-500">/ month</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">done-for-you bidding, plus ~3% of the award only if you win</p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Verified consultants prepare & submit the bid for you',
                'Up to 4 full tender preparations & submissions per month',
                'Accountants, economists & bid specialists on your side',
                'Plus ~3% success fee — payable only on award',
                'You fund application costs (bid security, fees, materials)',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            <Link href="/upgrade"
              className="mt-6 block rounded-lg bg-amber-500 py-2.5 text-center text-sm font-bold text-white hover:bg-amber-600 transition-colors">
              Request Platinum service
            </Link>
          </div>
          <div className="flex flex-col rounded-xl border-2 border-slate-700 p-6">
            <div className="text-sm font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
              <Building2 className="w-4 h-4" /> Enterprise
            </div>
            <div className="mt-2 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold text-slate-900">$7</span>
              <span className="text-sm text-slate-500">/ user / month</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">for organisations — $100 once-off setup (up to 100 staff), custom terms above</p>
            <ul className="mt-5 space-y-2.5 text-sm text-slate-700">
              {[
                'Pro features for every member of your team',
                'Shared workspace — bids, vault & documents',
                'Shared private tender listings & managed requests',
                'Role-based access — owner, admin, member, vendor',
              ].map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" /> {f}
                </li>
              ))}
            </ul>
            <div className="flex-1" />
            <Link href="/upgrade"
              className="mt-6 block rounded-lg bg-slate-800 py-2.5 text-center text-sm font-bold text-white hover:bg-slate-900 transition-colors">
              Request Enterprise
            </Link>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-6xl mx-auto px-6 sm:px-8 py-16 text-center">
        <FileText className="w-8 h-8 text-brand-600 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-slate-900">Ready for your next tender?</h2>
        <p className="mt-2 text-sm text-slate-500">{signedIn ? 'Head back to your dashboard to pick up where you left off.' : 'Create a free account and start bidding today.'}</p>
        <Link href={signedIn ? '/dashboard' : '/register'}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-bold text-white hover:bg-brand-700 transition-colors">
          {signedIn ? 'Open dashboard' : 'Create your account'} <ArrowRight className="w-4 h-4" />
        </Link>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="max-w-6xl mx-auto px-6 sm:px-8 py-8 flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-brand-600 flex items-center justify-center">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <span className="text-xs text-slate-500">
              © {new Date().getFullYear()} Tender Bill · Tender data from{' '}
              <a href="https://egp.praz.org.zw" target="_blank" rel="noreferrer" className="text-slate-600 hover:text-brand-700 underline">
                egp.praz.org.zw
              </a>
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs font-medium text-slate-600">
            <a href="#tenders" className="hover:text-brand-700">Live Tenders</a>
            <a href="#features" className="hover:text-brand-700">Features</a>
            <Link href="/glossary" className="hover:text-brand-700">Glossary</Link>
            <Link href="/consultants/join" className="hover:text-brand-700">For consultants</Link>
            <Link href="/login" className="hover:text-brand-700">Sign in</Link>
            <Link href="/register" className="hover:text-brand-700">Create account</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
