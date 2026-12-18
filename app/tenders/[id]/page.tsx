'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import {
  ArrowLeft, Building2, CalendarClock, Clock, ExternalLink, FileDown, FilePlus2,
  Landmark, MapPin, Package, Receipt, Save, Wallet,
} from 'lucide-react'
import type { TenderDetail } from '@/lib/types'
import { useAuth } from '@/components/auth-provider'
import { WorkspaceError } from '@/components/workspace-ui'
import { saveBid } from '@/lib/client'
import { timeUntil } from '@/lib/format'
import { Card, CategoryBadge, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'
import { saveWorkspaceBid, useWorkspaceAction } from '@/lib/workspace-client'

function Field({ label, value }: { label: string; value?: string }) {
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
  const { configured, auth, loading, can } = useAuth()
  const saveAction = useWorkspaceAction()
  const [tender, setTender] = useState<TenderDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedKey, setSavedKey] = useState('')

  useEffect(() => {
    fetch(`/api/tenders/${id}`)
      .then(async (r) => {
        const d = await r.json()
        if (!r.ok) throw new Error(d.error ?? 'Failed')
        setTender(d.tender)
      })
      .catch((e) => setError(e.message))
  }, [id])

  if (error) {
    return (
      <div className="p-6 max-w-3xl">
        <Link href="/tenders" className="text-sm text-brand-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to tenders</Link>
        <Card className="p-8 mt-4 text-center text-slate-500">Could not load tender {id}: {error}</Card>
      </div>
    )
  }
  if (!tender) {
    return <div className="p-6"><Spinner label={`Fetching tender ${id} from eGP…`} /></div>
  }

  const until = timeUntil(tender.closingTs)
  const saveKey = `${id}:${auth.user?.id}:${auth.activeOrgId}`
  const saved = savedKey === saveKey

  const handleSave = () => {
    if (configured) {
      void saveAction.run(async () => {
        await saveWorkspaceBid(tender)
        setSavedKey(saveKey)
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
    <div className="p-6 space-y-5 max-w-7xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/tenders" className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> All tenders
        </Link>
        <div className="flex items-center gap-2">
          <a href={tender.sourceUrl} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50">
            <ExternalLink className="w-4 h-4" /> View on eGP
          </a>
          <button onClick={handleSave} disabled={saved || saveAction.pending || (configured && (loading || !can('bids.create')))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
            <Save className="w-4 h-4" /> {saved ? 'Saved to My Bids' : 'Save to My Bids'}
          </button>
          <Link href={`/prepare/${tender.id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            <FilePlus2 className="w-4 h-4" /> Prepare Bid Document
          </Link>
        </div>
      </div>
      <WorkspaceError message={saveAction.error} />

      <Card className="p-5">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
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
          <div className={cn('rounded-xl px-4 py-3 text-center shrink-0',
            until.closed ? 'bg-slate-100' : until.urgent ? 'bg-red-50' : 'bg-brand-50')}>
            <div className="text-[11px] font-medium text-slate-500 uppercase">Closes in</div>
            <div className={cn('text-2xl font-bold', until.closed ? 'text-slate-500' : until.urgent ? 'text-red-600' : 'text-brand-700')}>
              {until.label}
            </div>
            <div className="text-xs text-slate-500 inline-flex items-center gap-1"><Clock className="w-3 h-3" />{tender.closingDate}</div>
          </div>
        </div>
      </Card>

      <div className="grid lg:grid-cols-3 gap-5">
        <Card className="p-5 lg:col-span-2">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><Landmark className="w-4 h-4 text-brand-600" /> Procurement Details</h2>
          <dl className="grid grid-cols-2 md:grid-cols-3 gap-x-6 gap-y-4">
            <Field label="Procurement Method" value={tender.procurementMethod} />
            <Field label="Class of Procurement" value={tender.classOfProcurement} />
            <Field label="Lot Type" value={tender.lotType} />
            <Field label="Procurement Rules" value={tender.procurementRules} />
            <Field label="Funding Source" value={tender.fundingSource} />
            <Field label="Delivery Location" value={tender.deliveryLocation} />
            <Field label="Delivery Period" value={tender.deliveryPeriod} />
            <Field label="Bid Validity" value={tender.bidValidityDays ? `${tender.bidValidityDays} days` : ''} />
            <Field label="Supplier Categories" value={tender.requiredSupplierCategories} />
          </dl>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-3 flex items-center gap-2"><CalendarClock className="w-4 h-4 text-brand-600" /> Timeline & Fees</h2>
          <dl className="space-y-3">
            <Field label="Published" value={tender.publishedDate || tender.publishDate} />
            <Field label="Closing" value={tender.closingDate} />
            <Field label="Last Updated" value={tender.lastUpdated} />
            <Field label="Tender Addendums" value={tender.addendums} />
          </dl>
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
            <div className="flex justify-between text-sm"><span className="text-slate-500 inline-flex items-center gap-1.5"><Receipt className="w-4 h-4" />Bid Form Fee</span><span className="font-semibold">{tender.bidFormFee === '0' || !tender.bidFormFee ? 'Free' : `US$${tender.bidFormFee}`}</span></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500 inline-flex items-center gap-1.5"><Wallet className="w-4 h-4" />SPOC Fee</span><span className="font-semibold">{tender.spocFee ? `US$${tender.spocFee}` : '—'}</span></div>
            <div className="flex justify-between text-sm"><span className="text-slate-500 inline-flex items-center gap-1.5"><FileDown className="w-4 h-4" />Downloads</span><span className="font-semibold">{tender.downloads || '—'}</span></div>
          </div>
        </Card>
      </div>

      {tender.description && (
        <Card className="p-5">
          <h2 className="font-semibold text-slate-800 mb-2">Description</h2>
          <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">{tender.description}</p>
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
                  <th className="px-4 py-2.5 font-medium">UNSPSC</th>
                  <th className="px-4 py-2.5 font-medium">Lot</th>
                  <th className="px-4 py-2.5 font-medium">Description</th>
                  <th className="px-4 py-2.5 font-medium text-right">Qty</th>
                  <th className="px-4 py-2.5 font-medium">UoM</th>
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
