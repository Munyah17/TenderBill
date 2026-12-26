'use client'

import { Send } from 'lucide-react'
import { AdminTweetControl } from '@/components/admin-tweet-control'
import { useAuth } from '@/components/auth-provider'
import { Spinner } from '@/components/ui'
import { WorkspaceNotice } from '@/components/workspace-ui'

// Sidebar shortcut into the tweet control room — the same panel also lives as
// a tab inside /admin, so both entry points render the identical component.
export default function AdminTweetsPage() {
  const { configured, loading, auth, can } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Send className="size-6" /> Award Tweets</h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to manage award auto-posting.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user || !can('admin.content') ? (
        <WorkspaceNotice title="Access restricted">This console is only available to authorised platform staff.</WorkspaceNotice>
      ) : <AdminTweetControl />}
    </div>
  )
}
