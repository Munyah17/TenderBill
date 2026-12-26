'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { BarChart3, BookOpen, BriefcaseBusiness, Building2, FileSpreadsheet, FileText, FolderKanban, Gavel, LayoutDashboard, LogOut, Megaphone, Menu, MessagesSquare, PlugZap, ScanSearch, Send, Shield, ShieldCheck, SlidersHorizontal, UserCog, X, type LucideIcon } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { NotificationBell } from '@/components/notification-bell'
import { SiteFooter, SiteHeader } from '@/components/site-chrome'
import { ORG_ROLE_LABELS, PLATFORM_ROLE_LABELS, type Permission } from '@/lib/permissions'
import { cn } from '@/lib/utils'

const NAV: { href: string; label: string; icon: LucideIcon; permission?: Permission; pro?: boolean }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/tenders', label: 'All Tenders', icon: ScanSearch },
  { href: '/glossary', label: 'Glossary', icon: BookOpen },
  { href: '/tenders/new', label: 'Publish Tender', icon: Megaphone, permission: 'tenders.list' },
  { href: '/preferences', label: 'Preferences', icon: SlidersHorizontal, pro: true },
  { href: '/tools', label: 'Doc Generators', icon: FileSpreadsheet, pro: true },
  { href: '/developers', label: 'API Access', icon: PlugZap, pro: true },
  { href: '/bids', label: 'My Bids', icon: FolderKanban, permission: 'bids.view' },
  { href: '/documents', label: 'Documents', icon: ShieldCheck, permission: 'docs.view' },
  { href: '/procure', label: 'Procurement Review', icon: Gavel, permission: 'procure.manage' },
  { href: '/consultant', label: 'Consultant Desk', icon: BriefcaseBusiness },
  { href: '/chat', label: 'Team Chat', icon: MessagesSquare },
  { href: '/org', label: 'Team & Org', icon: Building2 },
  { href: '/admin', label: 'Platform Admin', icon: Shield },
  { href: '/admin/users', label: 'User Management', icon: UserCog, permission: 'admin.users' },
  { href: '/admin/analytics', label: 'Analytics & Leads', icon: BarChart3, permission: 'admin.users' },
  { href: '/admin/tweets', label: 'Award Tweets', icon: Send, permission: 'admin.content' },
]

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { configured, auth, loading } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)

  // Close the mobile drawer whenever the route changes.
  useEffect(() => setMenuOpen(false), [pathname])

  // The sidebar belongs to signed-in dashboard portals only. Auth pages and
  // the landing page render their own chrome, so they stay bare.
  if (pathname === '/' || pathname === '/login' || pathname === '/register') {
    return <>{children}</>
  }

  // Wait for the session to resolve before choosing chrome — otherwise the
  // public header flashes for signed-in users, then gets replaced by the
  // sidebar shell once /api/auth/me returns.
  if (loading && configured) {
    return <>{children}</>
  }

  // Signed-out visitors get the public site header/footer instead of the
  // workspace sidebar — public pages like /tenders and /glossary stay usable
  // without an account.
  if (!auth.user && configured) {
    return (
      <div className="min-h-screen bg-white">
        <SiteHeader />
        <main>{children}</main>
        <SiteFooter />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen">
      {/* Mobile top bar */}
      <header className="no-print lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-slate-900 text-slate-200 flex items-center gap-3 px-4">
        <button
          type="button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="rounded-lg p-2 -ml-2 hover:bg-slate-800"
        >
          {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
        <Link href="/" className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md bg-brand-600 flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4 text-white" />
          </div>
          <span className="font-bold text-white truncate">Tenderpreneur</span>
        </Link>
      </header>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-950/60" onClick={() => setMenuOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-slate-900 text-slate-200 flex flex-col pt-14 overflow-y-auto">
            <SidebarBody />
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="no-print hidden lg:block w-60 shrink-0 bg-slate-900 text-slate-200 fixed inset-y-0 z-20 overflow-y-auto">
        <SidebarBody />
      </aside>

      <main className="flex-1 min-w-0 pt-14 lg:pt-0 lg:ml-60">{children}</main>
    </div>
  )
}

function SidebarBody() {
  const pathname = usePathname()
  const { configured, auth, can, isPro, switchOrg, signOut } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  const showPlatformAdmin = can('admin.users') || can('admin.orgs') || can('admin.sync') || can('admin.audit') || can('admin.content') || can('tenderdata.manage')
  const roleLabel = auth.orgRole ? ORG_ROLE_LABELS[auth.orgRole]
    : auth.platformRole ? PLATFORM_ROLE_LABELS[auth.platformRole]
    : 'Personal'

  async function runAccountAction(action: () => Promise<void>) {
    setError('')
    setPending(true)
    try {
      await action()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not update your session')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col">
      {configured && auth.user && (
        <div className="shrink-0 space-y-2 border-b border-slate-800 px-5 py-4">
          <label className="block text-xs font-medium text-slate-300">
            Workspace
            <select
              value={auth.activeOrgId ?? ''}
              disabled={pending}
              onChange={(event) => {
                const orgId = event.currentTarget.value || null
                void runAccountAction(() => switchOrg(orgId))
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-brand-500 disabled:opacity-60"
            >
              <option value="">Personal workspace</option>
              {auth.memberships.map(({ orgId, orgName }) => <option key={orgId} value={orgId}>{orgName}</option>)}
            </select>
          </label>
          <Link href="/org" className="text-xs font-medium text-brand-500 hover:underline">
            Create or manage an organisation
          </Link>
        </div>
      )}
      <nav className="flex-1 p-3 space-y-1">
        {configured && auth.user && <NotificationBell />}
        {NAV.map((item) => {
          if (item.permission && !can(item.permission)) return null
          if (item.href === '/org' && configured && !auth.user) return null
          if (item.href === '/admin' && !showPlatformAdmin) return null
          if (item.href === '/consultant' && !auth.consultantStatus) return null
          if (item.href === '/chat' && (!auth.user || !auth.activeOrgId)) return null
          // /admin matches exactly — its child routes (e.g. /admin/analytics)
          // are their own nav entries and must not double-highlight it.
          const active = item.href === '/admin'
            ? pathname === '/admin'
            : pathname === item.href || pathname.startsWith(`${item.href}/`)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                active ? 'bg-brand-600 text-white' : 'hover:bg-slate-800 text-slate-300',
              )}
            >
              <item.icon className="w-4.5 h-4.5" />
              {item.label}
              {item.pro && !isPro && <span className="ml-auto rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-400">PRO</span>}
            </Link>
          )
        })}
      </nav>
      {!configured ? (
        <div className="border-t border-slate-800 px-4 py-3">
          <span className="rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300">Local mode (no Supabase)</span>
        </div>
      ) : auth.user && (
        <div className="space-y-2 border-t border-slate-800 p-4">
          <p className="truncate text-sm font-semibold text-white" title={auth.user.fullName || auth.user.email}>
            {auth.user.fullName || auth.user.email}
          </p>
          <div className="flex items-center gap-1.5">
            <span className="inline-block rounded-full bg-slate-800 px-2.5 py-1 text-xs text-brand-100">{roleLabel}</span>
            {auth.plan === 'managed' || auth.orgPlan === 'managed' ? (
              <span className="inline-block rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-300">PLATINUM</span>
            ) : isPro ? (
              <span className="inline-block rounded-full bg-amber-400/20 px-2.5 py-1 text-xs font-bold text-amber-300">PRO</span>
            ) : (
              <Link href="/upgrade" className="inline-block rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-400 hover:text-amber-300">
                FREE · Upgrade
              </Link>
            )}
          </div>
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
          <button
            type="button"
            disabled={pending}
            onClick={() => void runAccountAction(signOut)}
            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-60"
          >
            <LogOut className="size-3.5" />
            Sign Out
          </button>
        </div>
      )}
      <div className="border-t border-slate-800 p-4 text-[11px] text-slate-500">
        Source:{' '}
        <a href="https://egp.praz.org.zw" target="_blank" rel="noreferrer" className="text-slate-400 hover:text-white underline">
          egp.praz.org.zw
        </a>
        <br />
        Procurement Regulatory Authority of Zimbabwe
      </div>
    </div>
  )
}
