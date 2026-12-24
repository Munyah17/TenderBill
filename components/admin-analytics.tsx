'use client'

import { useState } from 'react'
import { Activity, ArrowLeftRight, Clock3, Download, Eye, Globe2, MousePointerClick, Search, Smartphone, TrendingUp, UserPlus, Users } from 'lucide-react'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_TABLE, WorkspaceError, WorkspaceTabs } from '@/components/workspace-ui'
import { useWorkspaceData } from '@/lib/workspace-client'
import { PRIORITY_CATEGORIES } from '@/lib/categories'

type Row = Record<string, unknown>
type Summary = {
  days: number
  totals: {
    sessions: number; visitors: number; identified_users: number; page_views: number; events: number
    new_visitor_sessions: number; avg_duration_secs: number; avg_pages_per_session: number
  }
  daily: { day: string; sessions: number; visitors: number; users: number }[]
  top_pages: { path: string; views: number }[]
  events: { type: string; count: number }[]
  referrers: { host: string; sessions: number }[]
  utm: { source: string; medium: string; campaign: string; sessions: number }[]
  devices: { device: string; browser: string; os: string; sessions: number }[]
  countries: { country: string; sessions: number }[]
  interests: { interest: string; signals: number }[]
  top_tenders: { tender_id: string; title: string; views: number }[]
  lead_count: number
  recent_searches: { q: string; count: number }[]
}
type Lead = {
  id: string; email: string; full_name: string; phone: string; interests: string[]
  source: string; offer: string; consent: boolean; country: string; created_at: string
}
type Session = Row & { user_label: string | null }
type Payload = { summary: Summary; leads: Lead[]; signupsByDay: { day: string; count: number }[]; recentSessions: Session[] }

const SUBTABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'acquisition', label: 'Traffic Sources' },
  { id: 'interests', label: 'Interests & Content' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'leads', label: 'Leads' },
] as const

const CATEGORY_LABELS = new Map(PRIORITY_CATEGORIES.map((c) => [c.id, c.label]))

function fmtDur(secs: number) {
  if (secs < 60) return `${secs}s`
  if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`
  return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`
}

function Kpi({ label, value, sub, icon: Icon }: { label: string; value: string | number; sub?: string; icon: React.ComponentType<{ className?: string }> }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <Icon className="h-4 w-4 text-brand-600" />
      </div>
      <p className="mt-1.5 text-2xl font-bold text-slate-900">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="overflow-x-auto">
      <div className="border-b border-slate-100 px-4 py-3"><h3 className="text-sm font-semibold text-slate-800">{title}</h3></div>
      {children}
    </Card>
  )
}

function BarRow({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="flex items-center gap-2 py-1">
      <span className="w-40 shrink-0 truncate text-xs text-slate-600" title={label}>{label}</span>
      <div className="h-4 min-w-1 rounded bg-brand-500/80" style={{ width: `${Math.max(2, (value / Math.max(1, max)) * 100)}%` }} />
      <span className="shrink-0 text-xs font-semibold text-slate-700">{value}</span>
    </div>
  )
}

// Super-admin marketing console: who uses the app, when, from where, what
// they look at — plus captured leads with interest tags.
export function AdminAnalytics() {
  const [days, setDays] = useState(30)
  const [sub, setSub] = useState<(typeof SUBTABS)[number]['id']>('overview')
  const { data, error, reload } = useWorkspaceData<Payload>(`/api/admin/analytics?days=${days}`)

  const s = data?.summary
  const t = s?.totals

  function exportLeads() {
    if (!data?.leads.length) return
    const header = 'email,name,phone,interests,source,offer,consent,country,captured_at'
    const rows = data.leads.map((l) =>
      [l.email, l.full_name, l.phone, l.interests.join('|'), l.source, l.offer, l.consent, l.country, l.created_at]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Analytics window" className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
        <button onClick={reload} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Refresh</button>
        <WorkspaceTabs items={[...SUBTABS]} selected={sub} onChange={(id) => setSub(id as typeof sub)} />
      </div>
      <WorkspaceError message={error} />
      {!data && !error && <Spinner label="Crunching analytics…" />}

      {s && t && sub === 'overview' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Visitors" value={t.visitors} sub={`${t.new_visitor_sessions} new-visitor sessions`} icon={Users} />
            <Kpi label="Sessions" value={t.sessions} sub={`${t.avg_pages_per_session} pages / session`} icon={Activity} />
            <Kpi label="Page views" value={t.page_views} sub={`${t.events} total events`} icon={Eye} />
            <Kpi label="Avg. session" value={fmtDur(t.avg_duration_secs)} sub="active time on site" icon={Clock3} />
            <Kpi label="Identified users" value={t.identified_users} sub="signed-in during the window" icon={TrendingUp} />
            <Kpi label="Return rate" value={`${t.sessions ? Math.round(((t.sessions - t.new_visitor_sessions) / t.sessions) * 100) : 0}%`} sub="sessions from returning visitors" icon={ArrowLeftRight} />
            <Kpi label="Leads captured" value={s.lead_count} sub="popup / offer signups" icon={UserPlus} />
            <Kpi label="Engagement" value={`${t.visitors ? Math.round((t.page_views / Math.max(1, t.visitors))) : 0}`} sub="avg pages per visitor" icon={MousePointerClick} />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Daily sessions">
              <div className="px-4 py-3">
                {s.daily.map((d) => <BarRow key={d.day} label={d.day} value={d.sessions} max={Math.max(...s.daily.map((x) => x.sessions), 1)} />)}
                {!s.daily.length && <p className="py-4 text-sm text-slate-400">No sessions in this window.</p>}
              </div>
            </Panel>
            <Panel title="Signups per day">
              <div className="px-4 py-3">
                {data.signupsByDay.map((d) => <BarRow key={d.day} label={d.day} value={d.count} max={Math.max(...data.signupsByDay.map((x) => x.count), 1)} />)}
                {!data.signupsByDay.length && <p className="py-4 text-sm text-slate-400">No signups in this window.</p>}
              </div>
            </Panel>
            <Panel title="Top pages">
              <div className="px-4 py-3">
                {s.top_pages.map((p) => <BarRow key={p.path} label={p.path} value={p.views} max={Math.max(...s.top_pages.map((x) => x.views), 1)} />)}
                {!s.top_pages.length && <p className="py-4 text-sm text-slate-400">No page views recorded.</p>}
              </div>
            </Panel>
            <Panel title="Event mix">
              <div className="px-4 py-3">
                {s.events.map((e) => <BarRow key={e.type} label={e.type} value={e.count} max={Math.max(...s.events.map((x) => x.count), 1)} />)}
                {!s.events.length && <p className="py-4 text-sm text-slate-400">No events recorded.</p>}
              </div>
            </Panel>
          </div>
        </>
      )}

      {s && sub === 'acquisition' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Referrers">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Source</th><th>Sessions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.referrers.map((r) => <tr key={r.host}><td>{r.host}</td><td>{r.sessions}</td></tr>)}
                {!s.referrers.length && <tr><td colSpan={2} className="p-4 text-sm text-slate-400">No referrers yet.</td></tr>}
              </tbody>
            </table>
          </Panel>
          <Panel title="UTM campaigns">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Source</th><th>Medium</th><th>Campaign</th><th>Sessions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.utm.map((u, i) => <tr key={i}><td>{u.source}</td><td>{u.medium}</td><td>{u.campaign}</td><td>{u.sessions}</td></tr>)}
                {!s.utm.length && <tr><td colSpan={4} className="p-4 text-sm text-slate-400">No UTM-tagged traffic — tag your shared links with ?utm_source=…</td></tr>}
              </tbody>
            </table>
          </Panel>
          <Panel title="Devices & browsers">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Device</th><th>Browser</th><th>OS</th><th>Sessions</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.devices.map((d, i) => <tr key={i}><td className="capitalize"><Smartphone className="mr-1 inline h-3.5 w-3.5 text-slate-400" />{d.device}</td><td>{d.browser}</td><td>{d.os}</td><td>{d.sessions}</td></tr>)}
                {!s.devices.length && <tr><td colSpan={4} className="p-4 text-sm text-slate-400">No device data.</td></tr>}
              </tbody>
            </table>
          </Panel>
          <Panel title="Countries">
            <div className="px-4 py-3">
              {s.countries.map((c) => <BarRow key={c.country} label={c.country} value={c.sessions} max={Math.max(...s.countries.map((x) => x.sessions), 1)} />)}
              {!s.countries.length && <p className="py-4 text-sm text-slate-400"><Globe2 className="mr-1 inline h-4 w-4" />No geo data yet.</p>}
            </div>
          </Panel>
        </div>
      )}

      {s && sub === 'interests' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Interest signals (tenders viewed + lead picks)">
            <div className="px-4 py-3">
              {s.interests.map((i) => (
                <BarRow key={i.interest} label={CATEGORY_LABELS.get(i.interest) ?? i.interest} value={i.signals}
                  max={Math.max(...s.interests.map((x) => x.signals), 1)} />
              ))}
              {!s.interests.length && <p className="py-4 text-sm text-slate-400">No interest signals yet — they build as users view tenders and submit the popup.</p>}
            </div>
          </Panel>
          <Panel title="Most-viewed tenders">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Tender</th><th>Views</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {s.top_tenders.map((x) => (
                  <tr key={x.tender_id}>
                    <td className="font-medium"><a href={`/tenders/${x.tender_id}`} className="hover:text-brand-700">{x.title || x.tender_id}</a></td>
                    <td>{x.views}</td>
                  </tr>
                ))}
                {!s.top_tenders.length && <tr><td colSpan={2} className="p-4 text-sm text-slate-400">No tender views recorded.</td></tr>}
              </tbody>
            </table>
          </Panel>
          <Panel title="What people search for">
            <div className="px-4 py-3">
              {s.recent_searches.map((x) => <BarRow key={x.q} label={x.q} value={x.count} max={Math.max(...s.recent_searches.map((y) => y.count), 1)} />)}
              {!s.recent_searches.length && <p className="py-4 text-sm text-slate-400"><Search className="mr-1 inline h-4 w-4" />No searches recorded.</p>}
            </div>
          </Panel>
        </div>
      )}

      {s && sub === 'sessions' && (
        <Card className="overflow-x-auto">
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr>
              <th>Started</th><th>User</th><th>Pages</th><th>Duration</th><th>Landing</th><th>Source</th><th>Device</th><th>Country</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.recentSessions.map((x) => {
                const dur = Math.max(0, Math.round((new Date(x.last_seen as string).getTime() - new Date(x.started_at as string).getTime()) / 1000))
                return (
                  <tr key={x.session_id as string}>
                    <td className="whitespace-nowrap">{String(x.started_at).slice(0, 16).replace('T', ' ')}</td>
                    <td className="font-medium">{x.user_label ?? <span className="text-slate-400">anonymous{x.is_new_visitor ? ' · new' : ''}</span>}</td>
                    <td>{x.page_views as number}</td>
                    <td>{fmtDur(dur)}</td>
                    <td className="max-w-40 truncate text-xs">{x.landing_path as string}</td>
                    <td className="text-xs">{(x.referrer_host as string) || 'direct'}</td>
                    <td className="text-xs capitalize">{x.device as string} · {x.browser as string}</td>
                    <td className="text-xs">{(x.country as string) || '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {!data.recentSessions.length && <p className="p-4 text-sm text-slate-500">No sessions recorded yet.</p>}
        </Card>
      )}

      {s && sub === 'leads' && (
        <Card className="overflow-x-auto">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-800">Captured leads ({data.leads.length})</h3>
              <p className="text-xs text-slate-500">Marketing consents only — every row agreed to receive emails.</p>
            </div>
            <button onClick={exportLeads} disabled={!data.leads.length}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
          <table className={WORKSPACE_TABLE}>
            <thead className="bg-slate-50"><tr><th>Contact</th><th>Interests</th><th>Source</th><th>Country</th><th>Captured</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.leads.map((l) => (
                <tr key={l.id}>
                  <td className="font-medium">{l.full_name || '—'}<span className="block text-xs font-normal text-slate-500">{l.email}{l.phone ? ` · ${l.phone}` : ''}</span></td>
                  <td>
                    <div className="flex max-w-56 flex-wrap gap-1">
                      {l.interests.map((i) => (
                        <span key={i} className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700">{CATEGORY_LABELS.get(i) ?? i}</span>
                      ))}
                      {!l.interests.length && <span className="text-xs text-slate-400">—</span>}
                    </div>
                  </td>
                  <td className="text-xs">{l.source}<span className="block text-slate-400">{l.offer}</span></td>
                  <td className="text-xs">{l.country || '—'}</td>
                  <td className="text-xs">{l.created_at.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.leads.length && <p className="p-4 text-sm text-slate-500">No leads captured yet — the popup runs for anonymous visitors.</p>}
        </Card>
      )}
    </div>
  )
}
