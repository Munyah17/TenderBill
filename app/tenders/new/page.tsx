'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { ArrowLeft, Banknote, CheckCircle2, Megaphone } from 'lucide-react'
import { OTHER_LABELS, PRIORITY_CATEGORIES } from '@/lib/categories'
import type { DirectTender } from '@/lib/direct'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WORKSPACE_BUTTON, WORKSPACE_INPUT } from '@/components/workspace-ui'
import { useWorkspaceAction, workspaceRequest } from '@/lib/workspace-client'
import { categoryLabel } from '@/components/ui'
import { cn } from '@/lib/utils'

const CATEGORY_OPTIONS = [
  ...PRIORITY_CATEGORIES.map((c) => c.id),
  ...Object.keys(OTHER_LABELS),
]

function Field({ label, children, span }: { label: string; children: React.ReactNode; span?: boolean }) {
  return (
    <label className={cn('text-sm font-medium text-slate-700 block', span && 'sm:col-span-2')}>
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

export default function NewDirectTenderPage() {
  const { configured, auth, can, loading } = useAuth()
  const enterprise = !!auth.orgPlan && auth.orgPlan !== 'free'
  const action = useWorkspaceAction()
  const [done, setDone] = useState<DirectTender | null>(null)
  const [categories, setCategories] = useState<string[]>([])

  const orgName = auth.memberships.find((m) => m.orgId === auth.activeOrgId)?.orgName ?? ''

  if (loading) {
    return <div className="p-10 flex justify-center"><Spinner label="Loading your workspace…" /></div>
  }
  if (configured && !auth.user) {
    return <div className="p-4 sm:p-6 max-w-3xl"><WorkspaceNotice title="Sign in required">You need to sign in before publishing a tender listing.</WorkspaceNotice></div>
  }
  if (!can('tenders.list')) {
    return <div className="p-4 sm:p-6 max-w-3xl"><WorkspaceNotice title="Access restricted">Your role cannot publish direct tender listings. Ask your organisation admin for the Tender Vendor role.</WorkspaceNotice></div>
  }
  if (!auth.activeOrgId) {
    return (
      <div className="p-4 sm:p-6 max-w-3xl">
        <WorkspaceNotice title="Organisation workspace required">
          Direct listings are published under an organisation.{' '}
          <Link href="/org" className="text-brand-700 font-medium hover:underline">Create or switch to an organisation</Link>{' '}
          first, then come back here.
        </WorkspaceNotice>
      </div>
    )
  }
  if (!enterprise) {
    return (
      <div className="p-4 sm:p-6 max-w-3xl space-y-4">
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-brand-600" /> Publish a Tender
        </h1>
        <WorkspaceNotice title="Enterprise plan required">
          Posting private tender listings is an <b>Enterprise plan</b> feature. Upgrade{' '}
          <span className="font-medium">{orgName || 'your organisation'}</span> to post tenders directly on Tenderpreneur —{' '}
          <Link href="/upgrade" className="text-brand-700 font-medium hover:underline">see plans</Link>.
        </WorkspaceNotice>
      </div>
    )
  }

  const toggleCategory = (id: string) =>
    setCategories((list) => (list.includes(id) ? list.filter((c) => c !== id) : [...list, id]))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const closingDate = String(form.get('closing_date') ?? '').trim()
    await action.run(async () => {
      const listing = await workspaceRequest<DirectTender>('/api/tenders/direct', {
        method: 'POST',
        body: {
          title: String(form.get('title') ?? ''),
          reference: String(form.get('reference') ?? ''),
          procuring_entity: String(form.get('procuring_entity') ?? ''),
          description: String(form.get('description') ?? ''),
          category_names: categories.map(categoryLabel),
          closing_ts: closingDate ? new Date(`${closingDate}T17:00:00`).toISOString() : null,
          closing_date: closingDate
            ? new Date(`${closingDate}T17:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
            : '',
          delivery_location: String(form.get('delivery_location') ?? ''),
          contact_email: String(form.get('contact_email') ?? ''),
          contact_phone: String(form.get('contact_phone') ?? ''),
        },
      })
      setDone(listing)
    })
  }

  if (done) {
    const awaitingPayment = done.status === 'awaiting_payment'
    return (
      <div className="p-4 sm:p-6 max-w-3xl space-y-4">
        <Card className="p-8 text-center space-y-3">
          <CheckCircle2 className={cn('w-10 h-10 mx-auto', awaitingPayment ? 'text-amber-500' : 'text-brand-600')} />
          <h1 className="text-xl font-bold text-slate-900">
            {awaitingPayment ? 'Awaiting publishing fee' : 'Listing submitted for review'}
          </h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {awaitingPayment ? (
              <>
                <span className="font-semibold">{done.title}</span> is saved. Pay the ${done.publish_fee_usd} once-off
                publishing fee (EcoCash / Paynow / bank transfer) — once our team confirms payment it enters
                the review queue. Track it under{' '}
                <Link href="/tenders?tab=direct&mine=1" className="text-brand-700 font-medium hover:underline">Private Listings</Link>.
              </>
            ) : (
              <>
                <span className="font-semibold">{done.title}</span> is now pending review by
                PRAZ / eGP officers. It will appear in the public tender feed once approved —
                you can track its status under{' '}
                <Link href="/tenders?tab=direct&mine=1" className="text-brand-700 font-medium hover:underline">Private Listings</Link>.
              </>
            )}
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link href="/tenders?tab=direct&mine=1" className={WORKSPACE_BUTTON}>View my listings</Link>
            <button type="button" onClick={() => { setDone(null); setCategories([]) }} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              Post another
            </button>
          </div>
        </Card>
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div>
        <Link href="/tenders" className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> All tenders
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 mt-2 flex items-center gap-2">
          <Megaphone className="w-6 h-6 text-brand-600" /> Publish a Tender
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Post a <span className="font-medium text-slate-700">private tender listing</span> under{' '}
          <span className="font-medium text-slate-700">{orgName}</span> — separate from official eGP tenders.
          It is reviewed by PRAZ / eGP officers before it goes live.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900">
        <Banknote className="mt-0.5 size-4 shrink-0" />
        <span>Publishing private listings is <b>included in your organisation&apos;s plan</b>. Listings are reviewed by PRAZ / eGP officers before going live.</span>
      </div>

      <WorkspaceError message={action.error} />

      <Card className="p-6">
        <form method="post" onSubmit={submit} className="grid sm:grid-cols-2 gap-4">
          <Field label="Tender title" span>
            <input name="title" required className={WORKSPACE_INPUT} placeholder="e.g. Supply and delivery of laptops" />
          </Field>
          <Field label="Reference number">
            <input name="reference" className={WORKSPACE_INPUT} placeholder="e.g. RFP-2026-014" />
          </Field>
          <Field label="Procuring entity">
            <input name="procuring_entity" required defaultValue={orgName} className={WORKSPACE_INPUT} />
          </Field>
          <Field label="Description / scope" span>
            <textarea name="description" rows={5} className={WORKSPACE_INPUT} placeholder="Describe what you are procuring, quantities, requirements…" />
          </Field>
          <Field label="Closing date">
            <input name="closing_date" type="date" className={WORKSPACE_INPUT} />
          </Field>
          <Field label="Delivery / project location">
            <input name="delivery_location" className={WORKSPACE_INPUT} placeholder="e.g. Harare" />
          </Field>
          <Field label="Contact email">
            <input name="contact_email" type="email" defaultValue={auth.user?.email ?? ''} className={WORKSPACE_INPUT} />
          </Field>
          <Field label="Contact phone">
            <input name="contact_phone" className={WORKSPACE_INPUT} placeholder="e.g. +263 71 000 0000" />
          </Field>
          <div className="sm:col-span-2">
            <div className="text-sm font-medium text-slate-700 mb-2">Categories</div>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_OPTIONS.map((id) => (
                <button key={id} type="button" onClick={() => toggleCategory(id)}
                  aria-pressed={categories.includes(id)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                    categories.includes(id)
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50',
                  )}>
                  {categoryLabel(id)}
                </button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2 pt-2">
            <button type="submit" disabled={action.pending} className={WORKSPACE_BUTTON}>
              {action.pending ? 'Submitting…' : 'Submit for review'}
            </button>
          </div>
        </form>
      </Card>
    </div>
  )
}
