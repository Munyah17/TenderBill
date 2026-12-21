'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Lock, MessageCircle, SendHorizonal, Users } from 'lucide-react'
import Link from 'next/link'
import { useAuth } from '@/components/auth-provider'
import { Spinner } from '@/components/ui'
import { WorkspaceNotice } from '@/components/workspace-ui'
import { workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

type ChatMessage = {
  id: string
  user_id: string
  sender_name: string
  body: string
  created_at: string
}

const POLL_MS = 5000
const NAME_COLORS = ['text-emerald-700', 'text-sky-700', 'text-violet-700', 'text-rose-700', 'text-amber-700', 'text-cyan-700', 'text-fuchsia-700']

function nameColor(name: string) {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) | 0
  return NAME_COLORS[Math.abs(hash) % NAME_COLORS.length]
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
}

function dayLabel(iso: string) {
  const date = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const key = (d: Date) => d.toDateString()
  if (key(date) === key(today)) return 'Today'
  if (key(date) === key(yesterday)) return 'Yesterday'
  return date.toLocaleDateString('en-ZW', { day: 'numeric', month: 'long', year: 'numeric' })
}

function timeLabel(iso: string) {
  return new Date(iso).toLocaleTimeString('en-ZW', { hour: '2-digit', minute: '2-digit' })
}

export function OrgChat() {
  const { auth } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const nearBottomRef = useRef(true)

  async function load(signal?: AbortSignal) {
    try {
      const rows = await workspaceRequest<ChatMessage[]>('/api/org/messages', { signal })
      setMessages(rows)
      setError('')
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Could not load messages')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, POLL_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth.activeOrgId])

  // Stick to the newest message unless the user has scrolled up to read back.
  useEffect(() => {
    const el = scrollRef.current
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight
  }, [messages])

  function onScroll() {
    const el = scrollRef.current
    if (!el) return
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const body = draft.trim()
    if (!body || sending) return
    setSending(true)
    setError('')
    try {
      const rows = await workspaceRequest<ChatMessage[]>('/api/org/messages', { method: 'POST', body: { body } })
      setMessages(rows)
      setDraft('')
      nearBottomRef.current = true
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send the message')
    } finally {
      setSending(false)
    }
  }

  if (!auth.activeOrgId) {
    return (
      <WorkspaceNotice title="Team Chat">
        Team chat lives inside an organisation workspace.{' '}
        <Link href="/org" className="font-semibold text-brand-700 underline">Create or join an organisation</Link> to collaborate.
      </WorkspaceNotice>
    )
  }
  if (loading) return <Spinner label="Loading team chat…" />
  if (error && !messages.length) {
    const isPlan = error.toLowerCase().includes('enterprise')
    return (
      <WorkspaceNotice title={isPlan ? 'Team Chat — Enterprise feature' : 'Team Chat'}>
        {error}{' '}
        {isPlan && <Link href="/upgrade" className="font-semibold text-brand-700 underline">See plans</Link>}
      </WorkspaceNotice>
    )
  }

  let lastDay = ''
  let lastSender = ''
  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Group header — WhatsApp-style bar */}
      <header className="flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-600 text-white">
          <Users className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold text-slate-900">
            {auth.memberships.find((m) => m.orgId === auth.activeOrgId)?.orgName ?? 'Team'} — group chat
          </h1>
          <p className="flex items-center gap-1 text-xs text-slate-500">
            <Lock className="h-3 w-3" /> Members only · updates every few seconds
          </p>
        </div>
        <MessageCircle className="ml-auto h-5 w-5 text-slate-300" />
      </header>

      {/* Message list */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="flex-1 space-y-1 overflow-y-auto bg-[#e5ddd5] bg-[radial-gradient(circle_at_1px_1px,rgba(0,0,0,0.04)_1px,transparent_0)] [background-size:22px_22px] px-4 py-4"
      >
        {messages.length === 0 && (
          <div className="mx-auto mt-10 max-w-sm rounded-lg bg-white/90 px-4 py-3 text-center text-xs text-slate-500 shadow-sm">
            No messages yet — say hello to the team. Messages here are visible to every member of this workspace.
          </div>
        )}
        {messages.map((message) => {
          const day = dayLabel(message.created_at)
          const own = message.user_id === auth.user?.id
          const newDay = day !== lastDay
          lastDay = day
          const firstOfRun = newDay || message.user_id !== lastSender
          lastSender = message.user_id
          return (
            <div key={message.id}>
              {newDay && (
                <div className="my-3 flex justify-center">
                  <span className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-500 shadow-sm">{day}</span>
                </div>
              )}
              <div className={cn('flex', own ? 'justify-end' : 'justify-start', firstOfRun ? 'mt-2.5' : 'mt-0.5')}>
                {!own && (
                  <span className={cn('mr-2 flex h-8 w-8 shrink-0 items-center justify-center self-end rounded-full bg-slate-600 text-[11px] font-bold text-white', !firstOfRun && 'invisible')}>
                    {initials(message.sender_name)}
                  </span>
                )}
                <div
                  className={cn(
                    'max-w-[78%] rounded-lg px-3 py-1.5 shadow-sm sm:max-w-[65%]',
                    own ? 'rounded-br-none bg-[#d9fdd3] text-emerald-950' : 'rounded-bl-none bg-white text-slate-900',
                  )}
                >
                  {!own && firstOfRun && (
                    <div className={cn('text-xs font-bold', nameColor(message.sender_name))}>{message.sender_name}</div>
                  )}
                  <p className="whitespace-pre-wrap break-words text-sm leading-snug">{message.body}</p>
                  <div className={cn('mt-0.5 text-right text-[10px]', own ? 'text-emerald-800/60' : 'text-slate-400')}>
                    {timeLabel(message.created_at)}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Composer */}
      <form onSubmit={send} className="flex items-end gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2.5">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message…"
          maxLength={2000}
          className="min-w-0 flex-1 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          aria-label="Type a message"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
        </button>
      </form>
      {error && messages.length > 0 && <p role="alert" className="bg-red-50 px-4 py-1.5 text-xs text-red-600">{error}</p>}
    </div>
  )
}
