'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { BellRing, Check, Gift, Loader2, X } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { PRIORITY_CATEGORIES } from '@/lib/categories'
import { cn } from '@/lib/utils'

const DISMISS_KEY = 'tb_lead_dismissed'
const DONE_KEY = 'tb_lead_done'
const DISMISS_DAYS = 14
const SHOW_DELAY_MS = 35_000
const SKIP_PATHS = ['/login', '/register', '/admin', '/legal']
const INTEREST_CHOICES = PRIORITY_CATEGORIES.slice(0, 10).map((c) => ({ id: c.id, label: c.label }))
const OFFER = 'Free weekly tender alerts'

// Marketing lead-capture popup for anonymous visitors. Fires once per
// 14 days — after 35s on site or on exit intent — offering a free weekly
// tender-alerts signup in exchange for contact details + interests.
export function LeadPopup() {
  const { configured, loading, auth } = useAuth()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [done, setDone] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ name: '', email: '', phone: '', website: '', consent: false })
  const [interests, setInterests] = useState<string[]>([])
  const shown = useRef(false)

  const eligible = configured && !loading && !auth.user
    && !SKIP_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  useEffect(() => {
    if (!eligible || shown.current) return
    try {
      if (localStorage.getItem(DONE_KEY)) return
      const dismissed = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
      if (Date.now() - dismissed < DISMISS_DAYS * 86_400_000) return
    } catch { /* show anyway */ }

    const show = () => {
      if (shown.current) return
      shown.current = true
      setOpen(true)
    }
    const timer = setTimeout(show, SHOW_DELAY_MS)
    const onExit = (e: MouseEvent) => {
      if (e.clientY <= 0 && e.relatedTarget == null) show()
    }
    document.addEventListener('mouseout', onExit)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('mouseout', onExit)
    }
  }, [eligible])

  function dismiss() {
    setOpen(false)
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())) } catch { /* ignore */ }
  }

  function toggle(id: string) {
    setInterests((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setPending(true)
    try {
      const visitor = localStorage.getItem('tb_vid') ?? undefined
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: form.email,
          full_name: form.name,
          phone: form.phone,
          interests,
          source: 'popup',
          offer: OFFER,
          consent: form.consent,
          visitor_id: visitor,
          website: form.website, // honeypot
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error ?? 'Something went wrong')
      setDone(true)
      try { localStorage.setItem(DONE_KEY, '1') } catch { /* ignore */ }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setPending(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      role="dialog" aria-modal="true" aria-label="Free tender alerts signup">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="relative bg-gradient-to-br from-brand-600 to-emerald-700 px-6 py-5 text-white">
          <button onClick={dismiss} aria-label="Close"
            className="absolute right-3 top-3 rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
            <Gift className="h-4 w-4" /> Free — no card needed
          </div>
          <h2 className="mt-1 text-xl font-bold leading-snug">Never miss a tender deadline again</h2>
          <p className="mt-1 text-sm text-emerald-100">
            Get Zimbabwe's hottest eGP tenders in your inbox every week — filtered to what you care about.
          </p>
        </div>

        {done ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check className="h-6 w-6" /></span>
            <p className="mt-3 font-semibold text-slate-800">You're on the list!</p>
            <p className="mt-1 text-sm text-slate-500">Watch your inbox for this week's tender roundup.</p>
            <button onClick={dismiss} className="mt-4 text-sm font-semibold text-brand-700 hover:underline">Continue browsing</button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3 px-6 py-5">
            <input type="text" name="website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })}
              className="hidden" tabIndex={-1} autoComplete="off" aria-hidden="true" />
            <div className="grid gap-3 sm:grid-cols-2">
              <input type="text" placeholder="Your name" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500" />
              <input type="tel" placeholder="Phone / WhatsApp (optional)" value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500" />
            </div>
            <input type="email" required placeholder="Email address" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500" />

            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-500">What do you supply? <span className="font-normal">(pick any)</span></p>
              <div className="flex flex-wrap gap-1.5">
                {INTEREST_CHOICES.map((c) => (
                  <button key={c.id} type="button" onClick={() => toggle(c.id)}
                    className={cn('rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                      interests.includes(c.id)
                        ? 'border-brand-600 bg-brand-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-brand-300')}>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-500">
              <input type="checkbox" required checked={form.consent}
                onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-0.5 accent-brand-600" />
              <span>I agree to receive tender alerts and marketing emails. Unsubscribe anytime.</span>
            </label>

            {error && <p className="text-xs font-medium text-red-600">{error}</p>}
            <button type="submit" disabled={pending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
              Send me the tenders
            </button>
            <button type="button" onClick={dismiss} className="w-full text-center text-xs text-slate-400 hover:text-slate-600">
              No thanks, I'll browse
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
