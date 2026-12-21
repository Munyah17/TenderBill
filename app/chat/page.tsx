'use client'

import { OrgChat } from '@/components/org-chat'
import { useAuth } from '@/components/auth-provider'
import { Spinner } from '@/components/ui'
import { WorkspaceNotice } from '@/components/workspace-ui'

export default function ChatPage() {
  const { configured, auth, loading } = useAuth()
  return (
    <div className="workspace-container">
      {!configured ? (
        <WorkspaceNotice title="Team Chat">
          Configure Supabase using <code>.env.example</code> and apply the RBAC migration to enable team chat.
        </WorkspaceNotice>
      ) : loading ? (
        <Spinner label="Loading workspace…" />
      ) : !auth.user ? (
        <WorkspaceNotice title="Sign in required">Sign in to use team chat.</WorkspaceNotice>
      ) : (
        <OrgChat key={auth.activeOrgId ?? 'personal'} />
      )}
    </div>
  )
}
