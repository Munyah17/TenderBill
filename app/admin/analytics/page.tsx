'use client'

import { BarChart3 } from 'lucide-react'
import { AdminAnalytics } from '@/components/admin-analytics'
import { useAuth } from '@/components/auth-provider'
import { Spinner } from '@/components/ui'
import { WorkspaceNotice } from '@/components/workspace-ui'

// Sidebar shortcut into the analytics console — the same panel also lives as
// a tab inside /admin, so both entry points render the identical component.
export default function AnalyticsPage() {
  const { configured, loading, auth, can } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BarChart3 className="size-6" /> Analytics &amp; Leads</h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to use the analytics console.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !can('admin.users') ? (
        <WorkspaceNotice title="Access restricted">This console is only available to authorised platform staff.</WorkspaceNotice>
      ) : <AdminAnalytics />}
    </div>
  )
}
