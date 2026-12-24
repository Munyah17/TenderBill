'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck } from 'lucide-react'
import { workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type AppNotification = {
  id: number
  type: string
  title: string
  body: string
  link: string | null
  read: boolean
  created_at: string
}

const POLL_MS = 60_000

function ago(iso: string) {
  const mins = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.round(hrs / 24)}d ago`
}

// Sidebar notification bell: unread badge + dropdown of tender alerts
// (closing-date changes and updates on watched tenders).
export function NotificationBell() {
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const d = await workspaceRequest<{ notifications: AppNotification[]; unread: number }>('/api/notifications')
        if (cancelled) return
        setItems(d.notifications)
        setUnread(d.unread)
      } catch { /* notifications are best-effort */ }
    }
    void load()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  async function markRead(id?: number) {
    try {
      await workspaceRequest('/api/notifications', { method: 'PATCH', body: id === undefined ? { all: true } : { id } })
      setItems((prev) => prev.map((n) => (id === undefined || n.id === id ? { ...n, read: true } : n)))
      setUnread((prev) => (id === undefined ? 0 : Math.max(0, prev - 1)))
    } catch { /* best-effort */ }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        className="relative flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-slate-800"
      >
        <span className="relative">
          <Bell className="h-4.5 w-4.5" />
          {unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[9px] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </span>
        Notifications
      </button>

      {open && (
        <div className="absolute left-0 top-full z-40 mt-1 w-80 max-w-[80vw] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-800 shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-500">Notifications</span>
            {unread > 0 && (
              <button onClick={() => void markRead()} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto">
            {!items.length && <p className="px-4 py-6 text-center text-xs text-slate-400">No notifications yet — watch a tender to get change alerts.</p>}
            {items.map((n) => (
              <div key={n.id} className={cn('border-b border-slate-50 px-4 py-3 last:border-0', !n.read && 'bg-brand-50/60')}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-semibold leading-snug">{n.title}</p>
                  {!n.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-500" />}
                </div>
                {n.body && <p className="mt-0.5 text-xs text-slate-500">{n.body}</p>}
                <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-400">
                  <span>{ago(n.created_at)}</span>
                  {n.link && (
                    <Link href={n.link} onClick={() => { setOpen(false); if (!n.read) void markRead(n.id) }} className="font-semibold text-brand-700 hover:underline">
                      View tender
                    </Link>
                  )}
                  {!n.read && !n.link && (
                    <button onClick={() => void markRead(n.id)} className="font-semibold text-brand-700 hover:underline">Mark read</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
