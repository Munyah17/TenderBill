'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  AlertTriangle, ArrowLeft, Banknote, Bell, BellRing, BookOpen, Building2, CalendarClock, ClipboardList,
  Clock, Crown, ExternalLink, FileDown, FilePlus2, FileText, Gauge, Landmark, MapPin, Package,
  Paperclip, Receipt, Save, Trophy, Wallet,
} from 'lucide-react'
import { bidReadiness } from '@/lib/analysis'
import { ManagedRequestButton } from '@/components/managed-request'
import { directDetail, type DirectTender } from '@/lib/direct'
import type { TenderDetail } from '@/lib/types'
import { applySteps, glossaryForTender, plainSummary } from '@/lib/guide'
import { ExplainedText, TermTip } from '@/components/term-tip'
import { useAuth } from '@/components/auth-provider'
import { WorkspaceError } from '@/components/workspace-ui'
import { saveBid } from '@/lib/client'
import { timeUntil } from '@/lib/format'
import { Card, CategoryBadge, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import { saveWorkspaceBid, useWorkspaceAction, workspaceRequest } from '@/lib/workspace-client'
import { trackEvent } from '@/lib/track'

function Field({ label, value }: { label: React.ReactNode; value?: string }) {
  if (!value) return null
  return (
    <div>
      <dt className="text-[11px] font-medium text-slate-400 uppercase tracking-wide">{label}</dt>
      <dd className="text-sm text-slate-800 mt-0.5">{value}</dd>
    </div>
  )
}

export default function TenderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { configured, auth, loading, can, isPro } = useAuth()
  const saveAction = useWorkspaceAction()
  const watchAction = useWorkspaceAction()
  const [tender, setTender] = useState<TenderDetail | null>(null)
  const [directRow, setDirectRow] = useState<DirectTender | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paywall, setPaywall] = useState<'signin' | 'upgrade' | null>(null)
  const [restricted, setRestricted] = useState(false)
  const [savedKey, setSavedKey] = useState('')
  const [watching, setWatching] = useState(false)

  useEffect(() => {
    if (id.startsWith('direct-')) {
      fetch(`/api/tenders/direct/${id.slice(7)}`)
        .then(async (r) => {
          const d = await r.json()
          if (!r.ok) {
            if (r.status === 401) setPaywall('signin')
            else if (r.status === 403) setPaywall('upgrade')
            throw new Error(d.error ?? 'Failed')
          }
          if (d.restricted) setRestricted(true)
          setDirectRow(d.listing)
          setTender(directDetail(d.listing))
        })
        .catch((e) => setError(e.message))
      return
    }
    fetch(`/api/tenders/${id}`)
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error ?? 'Failed')
        setTender(d.tender)
        trackEvent('tender_view', {
          tender_id: d.tender.id,
          title: d.tender.title?.slice(0, 160) ?? '',
          entity: d.tender.procuringEntity?.slice(0, 160) ?? '',
          categories: d.tender.priorityCategories ?? [],
        })
      })
      .catch((e) => setError(e.message))
  }, [id])

  useEffect(() => {
    if (!configured || !auth.user || id.startsWith('direct-')) return
    workspaceRequest<{ tender_id: string; kind: string }[]>('/api/follows')
      .then((rows) => setWatching(rows.some((r) => r.tender_id === id && r.kind === 'watchlist')))
      .catch(() => {})
  }, [configured, auth.user, id])

  const toggleWatch = () => {
    void watchAction.run(async () => {
      await workspaceRequest('/api/follows', {
        method: watching ? 'DELETE' : 'POST',
        body: { tender_id: id, kind: 'watchlist' },
      })
      setWatching(!watching)
      trackEvent('watch_tender', { tender_id: id, action: watching ? 'unwatch' : 'watch' })
    })
  }

  if (error && paywall) {
    const next = encodeURIComponent(`/tenders/${id}`)
    return (
      <div className="p-4 sm:p-6 max-w-3xl space-y-4">
        <Link href="/tenders" className="text-sm text-brand-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to tenders</Link>
        <Card className="p-8 text-center space-y-3">
          <h1 className="text-lg font-bold text-slate-900">Private listing</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            {paywall === 'signin'
              ? 'This is a private tender posted on Tenderpreneur. Sign in with a Pro, Platinum or Enterprise account to view it.'
              : 'Private tenders are visible on Pro, Platinum and Enterprise plans. Upgrade your account to view this listing.'}
          </p>
          <div className="pt-1 flex justify-center gap-3">
            {paywall === 'signin' ? (
              <>
                <Link href={`/login?next=${next}`} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">Sign in</Link>
                <Link href={`/register?next=${next}`} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Create account</Link>
              </>
            ) : (
              <Link href="/upgrade" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">See plans</Link>
            )}
          </div>
        </Card>
      </div>
    )
  }
  if (error) {
    return (
      <div className="p-4 sm:p-6 max-w-3xl">
        <Link href="/tenders" className="text-sm text-brand-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to tenders</Link>
        <Card className="p-8 mt-4 text-center text-slate-500">Could not load tender {id}: {error}</Card>
      </div>
    )
  }
  if (!tender) {
    return <div className="p-6"><Spinner label={id.startsWith('direct-') ? `Loading listing ${id}…` : `Fetching tender ${id} from eGP…`} /></div>
  }

  const until = timeUntil(tender.closingTs)
  const readiness = bidReadiness(tender)
  const saveKey = `${id}:${auth.user?.id}:${auth.activeOrgId}`
  const saved = savedKey === saveKey
  const summary = plainSummary(tender)
  const steps = applySteps(tender)
  const glossary = glossaryForTender(tender)

  const handleSave = () => {
    if (configured) {
      void saveAction.run(async () => {
        await saveWorkspaceBid(tender)
        setSavedKey(saveKey)
        trackEvent('save_bid', { tender_id: tender.id })
      })
      return
    }
    saveBid({
      tenderId: tender.id,
      title: tender.title,
      entity: tender.procuringEntity,
      closingDate: tender.closingDate,
      savedAt: new Date().toISOString(),
      status: 'preparing',
    })
    setSavedKey(saveKey)
  }

  return (
    <div className="workspace-container space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/tenders" className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> All tenders
        </Link>
        <div className="flex items-center gap-2">
          {tender.sourceUrl && (
            <a href={tender.sourceUrl} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
              <ExternalLink className="w-4 h-4" /> View on eGP
            </a>
          )}
          {configured && auth.user && tender.source === 'egp' && (
            <button onClick={toggleWatch} disabled={watchAction.pending}
              title={watching ? 'Stop getting change alerts for this tender' : 'Get notified when this tender changes'}
              className={cn('inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-sm font-medium',
                watching ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                'disabled:opacity-60')}>
              {watching ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />} {watching ? 'Watching' : 'Watch'}
            </button>
          )}
          <button onClick={handleSave} disabled={saved || saveAction.pending || (configured && (loading || !can('bids.create')))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            <Save className="w-4 h-4" /> {saved ? 'Saved to My Bids' : 'Save to My Bids'}
          </button>
          {configured && !isPro ? (
            <Link href="/upgrade"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 text-sm font-semibold hover:bg-slate-200">
              <FilePlus2 className="w-4 h-4" /> Prepare Bid Package
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                <Crown className="w-3 h-3" /> PRO
              </span>
            </Link>
          ) : (
            <Link href={`/prepare/${tender.id}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
              <FilePlus2 className="w-4 h-4" /> Prepare Bid Package
            </Link>
          )}
        </div>
      </div>
      <WorkspaceError message={saveAction.error} />
      {configured && !loading && !auth.user && (
        <Card className="flex items-center justify-between gap-3 border-brand-200 bg-brand-50/60 px-4 py-3">
          <p className="text-sm text-brand-900">
            <strong>Create a free account</strong> to watch this tender, get alerts if the closing date moves, and generate a ready-to-submit bid package.
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <Link href={`/login?next=${encodeURIComponent(`/tenders/${id}`)}`}
              className="px-3 py-1.5 rounded-lg border border-brand-200 bg-white text-sm font-medium text-brand-700 hover:bg-brand-50">
              Sign in
            </Link>
            <Link href={`/register?next=${encodeURIComponent(`/tenders/${id}`)}`}
              className="px-3 py-1.5 rounded-lg bg-brand-600 text-sm font-semibold text-white hover:bg-brand-700">
              Create account
            </Link>
          </div>
        </Card>
      )}
      {configured && auth.user && <ManagedRequestButton tender={tender} />}

      <Card className="p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={cn('text-xs px-2 py-0.5 rounded font-semibold',
                tender.source === 'direct' ? 'bg-sky-100 text-sky-800' : 'bg-brand-100 text-brand-800')}>
                {tender.source === 'direct' ? 'Direct Listing' : 'eGP Portal'}
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">ID {tender.id}</span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">{tender.controlNumber}</span>
              {tender.status && <span className="text-xs px-2 py-0.5 rounded bg-brand-100 text-brand-800 font-medium">{tender.status}</span>}
              {tender.priorityCategories.map((c) => <CategoryBadge key={c} id={c} small />)}
            </div>
            <h1 className="text-xl font-bold text-slate-900 mt-2 leading-snug">{tender.title || tender.projectName}</h1>
            <div className="text-sm text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1"><Building2 className="w-4 h-4" />{tender.procuringEntity}</span>
              {tender.entityAddress && <span className="inline-flex items-center gap-1"><MapPin className="w-4 h-4" />{tender.entityAddress}</span>}
            </div>
          </div>
          <div className="flex gap-3 shrink-0">
            {tender.approvedBudget && (
              <div className="rounded-xl px-4 py-3 text-center bg-emerald-50 border border-emerald-200">
                <div className="text-[11px] font-medium text-emerald-700 uppercase">Contract value</div>
                <div className="text-2xl font-bold text-emerald-800 inline-flex items-center gap-1.5">
                  <Banknote className="w-5 h-5" />{tender.approvedBudget}
                </div>
                <div className="text-[11px] text-emerald-600">Approved budget</div>
              </div>
            )}
            <div className={cn('rounded-xl px-4 py-3 text-center shrink-0',
              until.closed ? 'bg-slate-100' : until.urgent ? 'bg-red-50' : 'bg-brand-50')}>
              <div className="text-[11px] font-medium text-slate-500 uppercase">Closes in</div>
              <div className={cn('text-2xl font-bold', until.closed ? 'text-slate-500' : until.urgent ? 'text-red-600' : 'text-brand-700')}>
                {until.label}
              </div>
              <div className="text-xs text-slate-500 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{tender.closingDate}</div>
            </div>
          </div>
        </div>
      </Card>

      {/* Award result — who won, when published on eGP */}
      {tender.award && (
        <Card className="p-5 border-emerald-300 bg-emerald-50/60">
          <h2 className="font-semibold text-emerald-900 mb-2 flex items-center gap-2">
            <Trophy className="w-4 h-4" /> <TermTip term="Award Notice" subtle>Award result</TermTip>
          </h2>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <span className="text-slate-700">
              Awarded to <strong className="text-emerald-900">{tender.award.awardee || 'a supplier'}</strong>
            </span>
            {tender.award.awardDate && <span className="text-slate-500">Award date: {tender.award.awardDate}</span>}
            <a href={tender.award.sourceUrl} target="_blank" rel="noreferrer"
              className="inline-flex items-center gap-1 text-brand-700 font-medium hover:underline">
              Award notice <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </Card>
      )}

      {/* Bid readiness heuristic */}
      <Card className="p-5">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="font-semibold text-slate-800 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-brand-600" /> Bid readiness
          </h2>
          <div className="flex items-center gap-3">
            <div className="w-40 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className={cn('h-full rounded-full',
                readiness.score >= 70 ? 'bg-brand-500' : readiness.score >= 40 ? 'bg-amber-500' : 'bg-red-500')}
                style={{ width: `${readiness.score}%` }} />
            </div>
            <span className="text-sm font-bold text-slate-800">{readiness.score}/100</span>
          </div>
        </div>
        {readiness.reasons.length > 0 && (
          <ul className="mt-3 space-y-1">
            {readiness.reasons.map((reason) => (
              <li key={reason} className="text-xs text-slate-600 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-px" /> {reason}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Direct listings carry their own contact/delivery details */}
      {directRow && (
        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-brand-600" /> Contact & Delivery
          </h2>
          {restricted ? (
            <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-slate-700">
              <span className="font-semibold">The posting organisation and submission details are hidden on the free plan.</span>{' '}
              Upgrade to Pro to see who posted this tender and apply directly.{' '}
              <Link href="/upgrade" className="text-brand-700 font-medium hover:underline">See plans</Link>
            </div>
          ) : (
            <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-4">
              <Field label="Contact email" value={directRow.contact_email} />
              <Field label="Contact phone" value={directRow.contact_phone} />
              <Field label="Delivery location" value={directRow.delivery_location} />
              <Field label="Reference" value={directRow.reference} />
            </dl>
          )}
          {directRow.status !== 'published' && (
            <p className="mt-4 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
              This listing is <span className="font-semibold">{directRow.status}</span>
              {directRow.status === 'rejected' && directRow.rejection_reason ? ` — ${directRow.rejection_reason}` : ''}.
            </p>
          )}
        </Card>
      )}

      {/* Plain-language guide for first-time bidders */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Card className="p-5 border-brand-200 bg-brand-50/40">
          <h2 className="font-semibold text-slate-800 mb-1 flex items-center gap-2">
            <FileText className="w-4 h-4 text-brand-600" /> 📝 Plain-Language Summary
          </h2>
          <p className="text-sm text-slate-700 font-medium mb-3">{summary.title}</p>
          <dl className="space-y-2.5">
            {summary.bullets.map((b) => (
              <div key={b.label}>
                <dt className="text-[11px] font-semibold text-brand-800 uppercase tracking-wide">{b.label}</dt>
                <dd className="text-sm text-slate-700 mt-0.5"><ExplainedText text={b.text} /></dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-brand-600" /> 📋 How to Apply — Step by Step
          </h2>
          <ol className="space-y-3">
            {steps.map((s) => (
              <li key={s.step} className="flex gap-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold inline-flex items-center justify-center mt-0.5">
                  {s.step}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-800"><ExplainedText text={s.title} /></div>
                  <p className="text-sm text-slate-600 mt-0.5"><ExplainedText text={s.detail} /></p>
                  {s.warn && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 mt-1.5 inline-flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> ⚠ {s.warn}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      {/* Jargon buster: glossary terms relevant to this tender */}
      {glossary.length > 0 && (
        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-1 flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-brand-600" /> 📖 Jargon Buster
          </h2>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Plain-English meanings of the tender terms used on this page.</p>
            <Link href="/glossary" className="shrink-0 text-xs font-semibold text-brand-700 hover:underline">Full glossary</Link>
          </div>
          <dl className="grid md:grid-cols-2 gap-x-8 gap-y-3">
            {glossary.map((g) => (
              <div key={g.term}>
                <dt className="text-sm font-semibold text-slate-800">{g.term}</dt>
                <dd className="text-sm text-slate-600 mt-0.5">{g.explanation}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      {/* Tender documents / attachments */}
      <Card className="p-5">
        <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2">
          <Paperclip className="w-4 h-4 text-brand-600" /> Tender Documents (Attachments)
        </h2>
        {(tender.documents?.length ?? 0) > 0 ? (
          <ul className="divide-y divide-slate-100">
            {(tender.documents ?? []).map((doc, i) => (
              <li key={i} className="py-2 flex items-center justify-between gap-3">
                <span className="text-sm text-slate-700 inline-flex items-center gap-2 min-w-0">
                  <FileDown className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">{doc.name}</span>
                </span>
                <a href={doc.url} target="_blank" rel="noreferrer"
                  className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                  <ExternalLink className="w-3.5 h-3.5" /> Open
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
            {tender.source === 'direct'
              ? 'No documents were attached to this private listing — contact the buyer using the details above.'
              : 'Documents are hosted on the eGP portal — you must be logged in as a registered supplier to download them.'}
          </p>
        )}
        {tender.sourceUrl ? (
          <a href={tender.sourceUrl} target="_blank" rel="noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
            <ExternalLink className="w-4 h-4" /> View original tender on eGP
          </a>
        ) : (
          <p className="mt-3 text-sm text-slate-500">
            Private listings are posted on Tenderpreneur — use the contact details above to engage the buyer.
          </p>
        )}
      </Card>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Landmark className="w-4 h-4 text-brand-600" /> Procurement Details</h2>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
            <Field label={<TermTip term="Procurement Method" subtle>Procurement Method</TermTip>} value={tender.procurementMethod} />
            <Field label={<TermTip term="Class of Procurement" subtle>Class of Procurement</TermTip>} value={tender.classOfProcurement} />
            <Field label={<TermTip term="Lot" subtle>Lot Type</TermTip>} value={tender.lotType} />
            <Field label="Procurement Rules" value={tender.procurementRules} />
            <Field label={<TermTip term="Funding Source" subtle>Funding Source</TermTip>} value={tender.fundingSource} />
            <Field label="Delivery Location" value={tender.deliveryLocation} />
            <Field label={<TermTip term="Delivery Period" subtle>Delivery Period</TermTip>} value={tender.deliveryPeriod} />
            <Field label={<TermTip term="Bid Validity Period" subtle>Bid Validity</TermTip>} value={tender.bidValidityDays ? `${tender.bidValidityDays} days` : ''} />
            <Field label="Bid Security" value={tender.bidSecurity} />
            <Field label="Site Visit / Pre-bid Meeting" value={tender.siteVisit} />
            <Field label={<TermTip term="Required Supplier Categories" subtle>Supplier Categories</TermTip>} value={tender.requiredSupplierCategories} />
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><CalendarClock className="w-4 h-4 text-brand-600" /> Timeline & Fees</h2>
          <dl className="space-y-3">
            <Field label="Published" value={tender.publishedDate || tender.publishDate} />
            <Field label="Closing" value={tender.closingDate} />
            <Field label="Last Updated" value={tender.lastUpdated} />
            <Field label={<TermTip term="Addendum" subtle>Tender Addendums</TermTip>} value={tender.addendums} />
          </dl>
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
            {tender.approvedBudget && (
              <div className="flex justify-between text-sm"><TermTip term="Approved Budget" subtle><span className="text-slate-500 inline-flex items-center gap-1.5"><Banknote className="w-4 h-4" />Approved Budget</span></TermTip><span className="font-semibold text-emerald-700">{tender.approvedBudget}</span></div>
            )}
            <div className="flex justify-between text-sm"><TermTip term="Bid Form Fee" subtle><span className="text-slate-500 inline-flex items-center gap-1.5"><Receipt className="w-4 h-4" />Bid Form Fee</span></TermTip><span className="font-semibold">{tender.bidFormFee === '0' || !tender.bidFormFee ? 'Free' : `US$${tender.bidFormFee}`}</span></div>
            <div className="flex justify-between text-sm"><TermTip term="SPOC Fee" subtle><span className="text-slate-500 inline-flex items-center gap-1.5"><Wallet className="w-4 h-4" />SPOC Fee</span></TermTip><span className="font-semibold">{tender.spocFee ? `US$${tender.spocFee}` : '—'}</span></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500 inline-flex items-center gap-1.5"><FileDown className="w-4 h-4" />Downloads</span><span className="font-semibold">{tender.downloads || '—'}</span></div>
          </div>
        </Card>
      </div>

      {tender.description && (
        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-2">Description</h2>
          <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed"><ExplainedText text={tender.description} /></p>
        </Card>
      )}

      {tender.lineItems.length > 0 && (
        <Card>
          <div className="px-5 py-3 border-b border-slate-100">
            <h2 className="font-semibold text-slate-800 flex items-center gap-2"><Package className="w-4 h-4 text-brand-600" /> Line Items ({tender.lineItems.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="px-4 py-2.5 font-medium">#</th>
                  <th className="px-4 py-2.5 font-medium"><TermTip term="UNSPSC" subtle>UNSPSC</TermTip></th>
                  <th className="px-4 py-2.5 font-medium"><TermTip term="Lot" subtle>Lot</TermTip></th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium text-right">Qty</th>
                  <th className="px-4 py-2.5 font-medium"><TermTip term="UoM" subtle>UoM</TermTip></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tender.lineItems.map((li, i) => (
                  <tr key={i}>
                    <td className="px-4 py-2.5 text-slate-500">{li.itemNo}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{li.unspsc}</td>
                    <td className="px-4 py-2.5 font-medium">{li.lotName}</td>
                    <td className="px-4 py-2.5 text-slate-600">{li.lotDescription}</td>
                    <td className="px-4 py-2.5 text-right font-medium">{li.quantity}</td>
                    <td className="px-4 py-2.5 text-slate-600">{li.unitOfMeasure}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
