'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Crown, Search, Shield, UserCog, Users } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_INPUT, WorkspaceNotice } from '@/components/workspace-ui'
import { PLATFORM_ROLE_LABELS } from '@/lib/permissions'
import { cn } from '@/lib/utils'

type UserRow = {
  id: string
  email: string
  username: string | null
  full_name: string
  account_type: 'individual' | 'business'
  platform_role: string | null
  subscription_tier: string
  subscription_expires_at: string | null
  is_active: boolean
  created_at: string
}

const PLAN_STYLE: Record<string, string> = {
  free: 'bg-slate-100 text-slate-600',
  pro: 'bg-brand-50 text-brand-700',
  managed: 'bg-amber-50 text-amber-700',
}

function UserMeta({ user }: { user: UserRow }) {
  return (
    <div className="flex items-center gap-2">
      <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', PLAN_STYLE[user.subscription_tier] ?? PLAN_STYLE.free)}>
        {user.subscription_tier === 'managed' ? 'Platinum' : user.subscription_tier}
      </span>
      {user.platform_role && (
        <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-white">
          <Shield className="size-2.5" />{PLATFORM_ROLE_LABELS[user.platform_role as keyof typeof PLATFORM_ROLE_LABELS] ?? user.platform_role}
        </span>
      )}
      <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold', user.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600')}>
        {user.is_active ? 'Active' : 'Inactive'}
      </span>
    </div>
  )
}

export default function AdminUsersPage() {
  const { configured, loading, auth, can } = useAuth()
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [plan, setPlan] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('q', q.trim())
      if (plan) params.set('plan', plan)
      if (role) params.set('role', role)
      if (status) params.set('status', status)
      const res = await fetch(`/api/admin/users?${params}`, { cache: 'no-store' })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not load users')
      const data = await res.json()
      setUsers(data.users)
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load users')
    }
  }, [q, plan, role, status])

  useEffect(() => {
    if (!auth.user || !can('admin.users')) return
    const timer = setTimeout(load, 300)
    return () => clearTimeout(timer)
  }, [load, auth.user, can])

  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><UserCog className="size-6" /> User Management</h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to manage platform users.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !can('admin.users') ? (
        <WorkspaceNotice title="Access restricted">User management is only available to authorised platform staff.</WorkspaceNotice>
      ) : (
        <>
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or username…"
                  className={`${WORKSPACE_INPUT} pl-9`} />
              </label>
              <select aria-label="Filter by plan" value={plan} onChange={(e) => setPlan(e.target.value)} className={WORKSPACE_INPUT}>
                <option value="">All plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="managed">Platinum</option>
              </select>
              <select aria-label="Filter by staff role" value={role} onChange={(e) => setRole(e.target.value)} className={WORKSPACE_INPUT}>
                <option value="">Any role</option>
                <option value="none">No staff role</option>
                {Object.entries(PLATFORM_ROLE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
              <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className={WORKSPACE_INPUT}>
                <option value="">Any status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </Card>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!users ? <Spinner label="Loading users…" /> : (
            <Card>
              <div className="divide-y divide-slate-100">
                {users.map((user) => (
                  <Link key={user.id} href={`/admin/users/${user.id}`} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
                    <div className="grid size-9 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-500">
                      {(user.full_name || user.email).slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {user.full_name || user.email}
                        {user.username && <span className="ml-1.5 text-xs font-normal text-slate-400">@{user.username}</span>}
                      </p>
                      <p className="truncate text-xs text-slate-500">{user.email}</p>
                    </div>
                    <div className="hidden sm:block"><UserMeta user={user} /></div>
                    <div className="sm:hidden"><Crown className="size-4 text-slate-300" /></div>
                    <ChevronRight className="hidden size-4 text-slate-300 sm:block" />
                  </Link>
                ))}
                {users.length === 0 && (
                  <p className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-slate-400"><Users className="size-4" /> No users match your filters.</p>
                )}
              </div>
              <p className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
                {users.length} user{users.length === 1 ? '' : 's'} — open a profile for full details and overrides.
              </p>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
