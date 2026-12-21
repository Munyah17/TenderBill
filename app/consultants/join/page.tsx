'use client'

import Link from 'next/link'
import { useState } from 'react'
import { BriefcaseBusiness, Check, Loader2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WORKSPACE_BUTTON, WORKSPACE_INPUT } from '@/components/workspace-ui'
import type { ConsultantProfile } from '@/lib/workspace'
import { useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

const STATUS_COPY = {
  pending: 'Your application is under review — the Tenderpreneur team will verify you shortly.',
  verified: 'You are a verified consultant. Head to your Consultant Desk to see assigned engagements.',
  suspended: 'Your membership is suspended. Contact the Tenderpreneur team.',
} as const

export default function JoinConsultants() {
  const { configured, loading, auth, refreshAuth } = useAuth()
  const { data, reload } = useWorkspaceData<ConsultantProfile[]>(
    configured && auth.user ? '/api/consultants' : null)
  const profile = data?.find((p) => p.user_id === auth.user?.id)
  const [form, setForm] = useState({ display_name: '', specialisation: '', rate_notes: '' })
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function apply(event: React.FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved(false)
    try {
      await workspaceRequest('/api/consultants', {
        method: 'POST',
        body: {
          display_name: form.display_name || auth.user?.fullName || '',
          specialisation: form.specialisation,
          rate_notes: form.rate_notes,
        },
      })
      setSaved(true)
      await refreshAuth()
      reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit your application')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-6 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
          <BriefcaseBusiness className="size-6" /> Join the Consultant Network
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Accountants, economists and bid consultants prepare and submit tenders for Tenderpreneur clients.
          Engagements are platform-brokered — the client pays Tenderpreneur, and we pay you less a platform fee
          (0.5% of the awarded contract value). You never deal with anonymous clients directly.
        </p>
      </div>

      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Configure Supabase to join the consultant network.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user ? (
        <WorkspaceNotice title="Create an account first">
          <Link href="/login?next=/consultants/join" className="text-brand-700 underline">Sign in</Link> or{' '}
          <Link href="/register" className="text-brand-700 underline">create a free account</Link> to apply.
        </WorkspaceNotice>
      ) : (
        <Card className="space-y-4 p-6">
          {profile && (
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <Check className="mt-0.5 size-4 shrink-0 text-brand-600" />
              <span>{STATUS_COPY[profile.status]}</span>
            </div>
          )}
          {profile?.status === 'suspended' ? null : (
            <form onSubmit={apply} className="space-y-4">
              <label className="block text-sm font-medium text-slate-700">
                Your trading name
                <input className={`${WORKSPACE_INPUT} mt-1.5`} required maxLength={120}
                  placeholder={auth.user.fullName || 'e.g. Moyo Consulting'}
                  value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Specialisation
                <input className={`${WORKSPACE_INPUT} mt-1.5`} required maxLength={200}
                  placeholder="e.g. Bid writing, accounting, engineering BOQs, ICT tenders"
                  value={form.specialisation} onChange={(e) => setForm({ ...form, specialisation: e.target.value })} />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Your rate card
                <textarea rows={3} className={`${WORKSPACE_INPUT} mt-1.5`} maxLength={1000}
                  placeholder="e.g. 3% of awarded value, or $150 flat per standard bid"
                  value={form.rate_notes} onChange={(e) => setForm({ ...form, rate_notes: e.target.value })} />
              </label>
              <WorkspaceError message={error} />
              {saved && <p role="status" className="text-sm font-medium text-brand-700">Application saved.</p>}
              <button type="submit" disabled={pending}
                className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`}>
                {pending && <Loader2 className="size-4 animate-spin" />}
                {profile ? 'Update application' : 'Apply to join'}
              </button>
            </form>
          )}
        </Card>
      )}
    </div>
  )
}
