'use client'

import Link from 'next/link'
import { useState } from 'react'
import { FileText, LayoutDashboard, Menu, X } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'

const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/tenders', label: 'Live Tenders' },
  { href: '/#features', label: 'Features' },
  { href: '/glossary', label: 'Glossary' },
  { href: '/#audiences', label: "Who it's for" },
  { href: '/#pricing', label: 'Pricing' },
]

export function SiteHeader() {
  const { configured, auth } = useAuth()
  const signedIn = configured && Boolean(auth.user)
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
      <div className="site-container h-16 flex items-center justify-between gap-6">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center">
            <FileText className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-slate-900">Tenderpreneur</span>
        </Link>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="hover:text-brand-700">{l.label}</Link>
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
        <nav className="md:hidden border-t border-slate-100 px-4 sm:px-6 py-3 flex flex-col gap-1 text-sm font-medium text-slate-700">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setMenuOpen(false)}
              className="rounded-lg px-2 py-2.5 hover:bg-slate-50 hover:text-brand-700">
              {l.label}
            </Link>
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
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 bg-slate-50">
      <div className="site-container py-8 flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-brand-600 flex items-center justify-center">
            <FileText className="w-4 h-4 text-white" />
          </div>
          <span className="text-xs text-slate-500">
            © {new Date().getFullYear()} Tenderpreneur · Tender data from{' '}
            <a href="https://egp.praz.org.zw" target="_blank" rel="noreferrer" className="text-slate-600 hover:text-brand-700 underline">
              egp.praz.org.zw
            </a>
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600">
          <Link href="/tenders" className="hover:text-brand-700">Live Tenders</Link>
          <Link href="/#features" className="hover:text-brand-700">Features</Link>
          <Link href="/glossary" className="hover:text-brand-700">Glossary</Link>
          <Link href="/consultants/join" className="hover:text-brand-700">For consultants</Link>
          <Link href="/login" className="hover:text-brand-700">Sign in</Link>
          <Link href="/register" className="hover:text-brand-700">Create account</Link>
        </div>
      </div>
    </footer>
  )
}
