'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle, Archive, ArrowLeft, ArrowRight, Building2, CheckCircle2, Crown, Download,
  FileText, Info, ListChecks, Loader2, Paperclip, Printer, Save, User, X,
} from 'lucide-react'
import { directDetail, type DirectTender } from '@/lib/direct'
import type { TenderDetail } from '@/lib/types'
import {
  EMPTY_PROFILE, loadProfile, saveBid, saveProfile, type CompanyProfile,
} from '@/lib/client'
import {
  buildChecklist, computeTotals, mergeTenderRequirements, validateBidDocDetailed,
  type BidFacts, type ChecklistItem, type PriceRow, type ValidationIssue,
} from '@/lib/docgen'
import { BID_PACKAGE_MANIFEST } from '@/lib/bid-package-manifest'
import { money } from '@/lib/format'
import { ExplainedText } from '@/components/term-tip'
import { Card, Spinner } from '@/components/ui'
import { useAuth } from '@/components/auth-provider'
import { WorkspaceError } from '@/components/workspace-ui'
import { cn } from '@/lib/utils'
import { saveWorkspaceBid, useWorkspaceAction } from '@/lib/workspace-client'

const STEPS = [
  { id: 'company', label: 'Your Company Details', icon: Building2 },
  { id: 'pricing', label: 'Price the Items', icon: FileText },
  { id: 'checklist', label: 'Check Your Documents', icon: ListChecks },
  { id: 'document', label: 'Submission Package', icon: CheckCircle2 },
]

const CURRENCIES = ['USD', 'ZWG', 'ZAR', 'EUR', 'GBP']

export default function PreparePage() {
  const { id } = useParams<{ id: string }>()
  const { configured, can, loading, isPro } = useAuth()
  const saveAction = useWorkspaceAction()
  const [saved, setSaved] = useState(false)
  const [tender, setTender] = useState<TenderDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(0)

  const [company, setCompany] = useState<CompanyProfile>(EMPTY_PROFILE)
  const [prices, setPrices] = useState<PriceRow[]>([])
  const [currency, setCurrency] = useState('USD')
  const [includeVat, setIncludeVat] = useState(true)
  const [vatRate, setVatRate] = useState(15.5)
  const [checklist, setChecklist] = useState<ChecklistItem[]>([])
  const [attachments, setAttachments] = useState<File[]>([])
  const [zipping, setZipping] = useState(false)
  const [downloadingDoc, setDownloadingDoc] = useState(false)
  const [packageError, setPackageError] = useState('')
  const [downloaded, setDownloaded] = useState('')
  const [docHtml, setDocHtml] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [reqSource, setReqSource] = useState('')
  const [reqUpload, setReqUpload] = useState<'idle' | 'uploading' | 'error'>('idle')
  const [reqUploadMsg, setReqUploadMsg] = useState('')
  const [facts, setFacts] = useState<BidFacts | null>(null)

  useEffect(() => {
    setCompany(loadProfile())
    const request = id.startsWith('direct-')
      ? fetch(`/api/tenders/direct/${id.slice(7)}`).then(async (r) => {
          const d = await r.json()
          if (!r.ok) throw new Error(d.error ?? 'Failed')
          return directDetail(d.listing as DirectTender)
        })
      : fetch(`/api/tenders/${id}`).then(async (r) => {
          const d = await r.json()
          if (!r.ok) throw new Error(d.error ?? 'Failed')
          return d.tender as TenderDetail
        })
    request
      .then(async (t) => {
        setTender(t)
        const items = t.lineItems.length
          ? t.lineItems
          : [{ itemNo: '1', unspsc: '', lotName: '', lotDescription: t.title, quantity: '1', unitOfMeasure: 'Lot' }]
        setPrices(
          items.map((li) => ({
            itemNo: li.itemNo,
            description: li.lotDescription || li.lotName || t.title,
            quantity: parseFloat(li.quantity) || 1,
            unit: li.unitOfMeasure || 'Each',
            unitPrice: 0,
          })),
        )
        setChecklist(buildChecklist(t))
        if (!id.startsWith('direct-')) {
          try {
            const r = await fetch(`/api/tenders/${t.id}/bid-requirements`)
            const d = await r.json().catch(() => null)
            if (r.ok && d?.requirements?.length) {
              setChecklist((prev) => mergeTenderRequirements(prev, d.requirements))
              setReqSource(d.sourceDoc ?? '')
            }
            if (r.ok && d?.facts) setFacts(d.facts)
          } catch {
            // tender-specific analysis is best-effort — the base checklist stands
          }
        }
      })
      .catch((e) => setError(e.message))
  }, [id])

  const docData = useMemo(
    () => tender && { tender, company, prices, currency, vatRate, includeVat, checklist, facts: facts ?? undefined },
    [tender, company, prices, currency, vatRate, includeVat, checklist, facts],
  )
  const totals = docData ? computeTotals(docData) : { sub: 0, vat: 0, total: 0 }
  const validation = useMemo<{ errors: ValidationIssue[]; warnings: ValidationIssue[] }>(
    () => (docData ? validateBidDocDetailed(docData) : { errors: [], warnings: [] }),
    [docData],
  )
  const packageFiles = BID_PACKAGE_MANIFEST

  useEffect(() => {
    if (!docData || step !== STEPS.length - 1) return
    let cancelled = false
    const timer = setTimeout(async () => {
      setPreviewLoading(true)
      setPackageError('')
      try {
        const form = new FormData()
        form.append('payload', JSON.stringify({ format: 'html', tender_id: docData.tender.id, company: docData.company, prices: docData.prices, currency: docData.currency, vatRate: docData.vatRate, includeVat: docData.includeVat, checklist: docData.checklist, facts: docData.facts }))
        const response = await fetch('/api/bid-package', { method: 'POST', body: form })
        const text = await response.text()
        if (!response.ok) {
          let message = 'Could not generate the document preview'
          try {
            const data = JSON.parse(text) as { error?: string }
            if (data.error) message = data.error
          } catch {}
          throw new Error(message)
        }
        if (!cancelled) setDocHtml(text)
      } catch (e) {
        if (!cancelled) setPackageError(e instanceof Error ? e.message : 'Could not generate the document preview')
      } finally {
        if (!cancelled) setPreviewLoading(false)
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [docData, step])

  if (error) {
    return (
      <div className="p-4 sm:p-6 max-w-3xl">
        <Link href={`/tenders/${id}`} className="text-sm text-brand-700 hover:underline inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to tender</Link>
        <Card className="p-8 mt-4 text-center text-slate-500">{error}</Card>
      </div>
    )
  }
  if (!tender) return <div className="p-6"><Spinner label={`Loading tender ${id}…`} /></div>

  // Auto bid-document generation is a Pro feature — free users keep the
  // plain-language guide and assemble the pack themselves.
  if (configured && !loading && !isPro) {
    return (
      <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
        <Link href={`/tenders/${tender.id}`} className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1"><ArrowLeft className="w-4 h-4" /> Back to tender</Link>
        <Card className="p-8 text-center">
          <Crown className="w-10 h-10 text-amber-500 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-slate-900">Bid Package Generator is a Pro feature</h1>
          <p className="text-sm text-slate-500 mt-2 max-w-lg mx-auto">
            On the Free plan you get the plain-language summary, step-by-step application guide and the
            document checklist on the tender page — then you assemble the bid pack yourself.
            Upgrade to Pro and Tenderpreneur generates the compliant, ready-to-submit document package automatically.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3 flex-wrap">
            <Link href="/upgrade"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-brand-600 text-white text-sm font-bold hover:bg-brand-700">
              <Crown className="w-4 h-4" /> Upgrade to Pro
            </Link>
            <Link href={`/tenders/${tender.id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50">
              View the free guide instead
            </Link>
          </div>
        </Card>
      </div>
    )
  }

  const setCompanyField = (k: keyof CompanyProfile, v: string | boolean) =>
    setCompany((c) => ({ ...c, [k]: v }))

  const profileComplete = Boolean(company.name && company.phone && company.signatory)

  const requestPackageFile = async (format: 'doc' | 'zip') => {
    if (!docData) throw new Error('Bid data is still loading')
    const form = new FormData()
    form.append('payload', JSON.stringify({ format, tender_id: docData.tender.id, company: docData.company, prices: docData.prices, currency: docData.currency, vatRate: docData.vatRate, includeVat: docData.includeVat, checklist: docData.checklist, facts: docData.facts }))
    if (format === 'zip') for (const file of attachments) form.append('attachments', file)
    const response = await fetch('/api/bid-package', { method: 'POST', body: form })
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      throw new Error(data.error ?? 'Could not create the bid package')
    }
    const filename = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1]
      ?? `Bid-Package-${tender?.controlNumber || tender?.id || 'export'}.${format === 'zip' ? 'zip' : 'doc'}`
    return { blob: await response.blob(), filename }
  }

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
    setDownloaded(filename)
  }

  const downloadPackage = async () => {
    setZipping(true)
    setPackageError('')
    try {
      const file = await requestPackageFile('zip')
      downloadBlob(file.blob, file.filename)
    } catch (e) {
      setPackageError(e instanceof Error ? e.message : 'Could not create the ZIP package')
    } finally {
      setZipping(false)
    }
  }

  const downloadWord = async () => {
    setDownloadingDoc(true)
    setPackageError('')
    try {
      const file = await requestPackageFile('doc')
      downloadBlob(file.blob, file.filename)
    } catch (e) {
      setPackageError(e instanceof Error ? e.message : 'Could not create the Word document')
    } finally {
      setDownloadingDoc(false)
    }
  }

  const finish = () => {
    if (configured) {
      void saveAction.run(async () => {
        setSaved(false)
        await saveWorkspaceBid(tender, { currency, prices, checklist })
        setSaved(true)
      })
      return
    }
    saveBid({
      tenderId: tender.id,
      title: tender.title,
      entity: tender.procuringEntity,
      closingDate: tender.closingDate,
      savedAt: new Date().toISOString(),
      status: 'ready',
    })
  }

  const companyFields: { key: keyof CompanyProfile; label: string; span?: boolean }[] = [
    { key: 'name', label: 'Company / bidder name *', span: true },
    { key: 'regNumber', label: 'Company registration no.' },
    { key: 'taxNumber', label: 'Tax clearance (ITF263) no.' },
    { key: 'prazCategory', label: 'PRAZ category code(s)' },
    { key: 'phone', label: 'Phone *' },
    { key: 'email', label: 'Email' },
    { key: 'contactPerson', label: 'Contact person' },
    { key: 'address', label: 'Physical address', span: true },
    { key: 'city', label: 'City' },
    { key: 'signatory', label: 'Authorised signatory *' },
    { key: 'signatoryTitle', label: 'Signatory title (e.g. Director)' },
    { key: 'bankName', label: 'Bank name' },
    { key: 'bankAccount', label: 'Bank account no.' },
    { key: 'experience', label: 'Relevant experience (brief)', span: true },
  ]

  return (
    <div className="workspace-container space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3 no-print">
        <Link href={`/tenders/${tender.id}`} className="text-sm text-slate-500 hover:text-brand-700 inline-flex items-center gap-1">
          <ArrowLeft className="w-4 h-4" /> Tender details
        </Link>
      </div>

      <div className="no-print">
        <h1 className="text-xl font-bold text-slate-900">Prepare Bid — <span className="font-mono text-base">{tender.controlNumber || tender.id}</span></h1>
        <p className="text-sm text-slate-500 mt-0.5 line-clamp-1">{tender.title}</p>
        <Link href={`/tenders/${tender.id}`} className="mt-1 text-xs text-brand-700 hover:underline inline-flex items-center gap-1">
          <Info className="w-3.5 h-3.5" /> New to tenders? Read the plain-language summary, step-by-step guide and jargon buster on the tender page.
        </Link>
      </div>

      <div className="no-print flex flex-wrap items-center gap-1 bg-white rounded-xl border border-slate-200 p-1.5 w-full sm:w-fit">
        {STEPS.map((s, i) => (
          <button key={s.id} onClick={() => setStep(i)}
            className={cn('inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors',
              i === step ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>
            <s.icon className="w-4 h-4" />{s.label}
          </button>
        ))}
      </div>

      {step === 0 && (
        <Card className="p-5 no-print">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-slate-800 flex items-center gap-2"><User className="w-4 h-4 text-brand-600" /> Your Company Details</h2>
              <p className="text-xs text-slate-500 mt-1">We use this to fill the submission letter and declarations.</p>
            </div>
            <button onClick={() => saveProfile(company)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 border border-brand-200 rounded-md px-2.5 py-1.5 hover:bg-brand-50">
              <Save className="w-3.5 h-3.5" /> Save for future bids
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {companyFields.map((f) => (
              <label key={f.key} className={cn('block', f.span && 'md:col-span-2')}>
                <span className="text-xs font-medium text-slate-500"><ExplainedText text={f.label} /></span>
                {f.key === 'experience' ? (
                  <textarea rows={3} value={company[f.key] as string} onChange={(e) => setCompanyField(f.key, e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                ) : (
                  <input value={company[f.key] as string} onChange={(e) => setCompanyField(f.key, e.target.value)}
                    className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500" />
                )}
              </label>
            ))}
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={company.vatRegistered} onChange={(e) => setCompanyField('vatRegistered', e.target.checked)} className="accent-brand-600 w-4 h-4" />
              VAT registered
            </label>
          </div>
          {!profileComplete && <p className="text-xs text-amber-600 mt-3">* Company name, phone and signatory are needed for the letter.</p>}
        </Card>
      )}

      {step === 1 && (
        <Card className="p-5 no-print">
          <div className="flex items-center justify-between flex-wrap gap-3 mb-1">
            <h2 className="font-semibold text-slate-800">Price the Items</h2>
            <div className="flex items-center gap-3 text-sm">
              <label className="flex items-center gap-1.5">Currency
                <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="px-2 py-1.5 rounded-md border border-slate-200">
                  {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={includeVat} onChange={(e) => setIncludeVat(e.target.checked)} className="accent-brand-600 w-4 h-4" />
                VAT
                {includeVat && (
                  <input type="number" step="0.1" value={vatRate} onChange={(e) => setVatRate(parseFloat(e.target.value) || 0)}
                    className="w-16 px-2 py-1.5 rounded-md border border-slate-200 text-right" />
                )}
                {includeVat && '%'}
              </label>
            </div>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            Enter the unit price for each item. VAT is automatically added at {vatRate}% unless you turn it off
            {company.vatRegistered ? '' : ' (only charge VAT if your company is VAT registered)'}.
          </p>
          {/* Mobile: one card per line item — a 6-column editable grid doesn't fit phones */}
          <div className="space-y-3 sm:hidden">
            {prices.map((r, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Item {r.itemNo}</span>
                  <span className="text-xs font-semibold text-slate-700">{money(r.quantity * r.unitPrice, currency)}</span>
                </div>
                <input value={r.description} placeholder="Item description"
                  onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, description: e.target.value } : x))}
                  className="mt-2 w-full px-2 py-1.5 rounded-md border border-slate-200 text-sm" />
                <div className="mt-2 grid grid-cols-3 gap-2">
                  <label className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Qty
                    <input type="number" min={0} value={r.quantity}
                      onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, quantity: parseFloat(e.target.value) || 0 } : x))}
                      className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 text-sm text-right" />
                  </label>
                  <label className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Unit
                    <input value={r.unit}
                      onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, unit: e.target.value } : x))}
                      className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 text-sm" />
                  </label>
                  <label className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Unit price
                    <input type="number" min={0} step="0.01" value={r.unitPrice || ''} placeholder="0.00"
                      onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, unitPrice: parseFloat(e.target.value) || 0 } : x))}
                      className="mt-0.5 w-full px-2 py-1.5 rounded-md border border-slate-200 text-sm text-right" />
                  </label>
                </div>
              </div>
            ))}
            <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
              <p className="flex justify-between py-1 text-slate-500"><span>Subtotal</span><span className="font-semibold text-slate-700">{money(totals.sub, currency)}</span></p>
              {includeVat && (
                <p className="flex justify-between py-1 text-slate-500"><span>VAT ({vatRate}%)</span><span className="font-semibold text-slate-700">{money(totals.vat, currency)}</span></p>
              )}
              <p className="flex justify-between border-t border-slate-200 py-1.5 font-bold"><span>Grand total</span><span className="text-brand-700">{money(totals.total, currency)}</span></p>
            </div>
          </div>
          <div className="overflow-x-auto hidden sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500 border-b border-slate-100">
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium min-w-56">Item description</th>
                  <th className="py-2 pr-3 font-medium text-right">Qty</th>
                  <th className="py-2 pr-3 font-medium">Unit</th>
                  <th className="py-2 pr-3 font-medium text-right">Unit price ({currency})</th>
                  <th className="py-2 font-medium text-right">Line total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {prices.map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 text-slate-500">{r.itemNo}</td>
                    <td className="py-2 pr-3">
                      <input value={r.description} onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, description: e.target.value } : x))}
                        className="w-full px-2 py-1.5 rounded-md border border-slate-200 text-sm" />
                    </td>
                    <td className="py-2 pr-3">
                      <input type="number" min={0} value={r.quantity} onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, quantity: parseFloat(e.target.value) || 0 } : x))}
                        className="w-20 px-2 py-1.5 rounded-md border border-slate-200 text-sm text-right" />
                    </td>
                    <td className="py-2 pr-3">
                      <input value={r.unit} onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, unit: e.target.value } : x))}
                        className="w-20 px-2 py-1.5 rounded-md border border-slate-200 text-sm" />
                    </td>
                    <td className="py-2 pr-3">
                      <input type="number" min={0} step="0.01" value={r.unitPrice || ''} placeholder="0.00"
                        onChange={(e) => setPrices((p) => p.map((x, j) => j === i ? { ...x, unitPrice: parseFloat(e.target.value) || 0 } : x))}
                        className="w-28 px-2 py-1.5 rounded-md border border-slate-200 text-sm text-right" />
                    </td>
                    <td className="py-2 text-right font-medium whitespace-nowrap">{money(r.quantity * r.unitPrice, currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200">
                  <td colSpan={5} className="py-2 text-right text-sm text-slate-500">Subtotal</td>
                  <td className="py-2 text-right font-semibold">{money(totals.sub, currency)}</td>
                </tr>
                {includeVat && (
                  <tr><td colSpan={5} className="py-1 text-right text-sm text-slate-500">VAT ({vatRate}%)</td>
                    <td className="py-1 text-right font-semibold">{money(totals.vat, currency)}</td></tr>
                )}
                <tr><td colSpan={5} className="py-2 text-right font-bold">Grand total</td>
                  <td className="py-2 text-right font-bold text-brand-700 text-base">{money(totals.total, currency)}</td></tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="p-5 no-print">
          <h2 className="font-semibold text-slate-800 mb-1">Check Your Documents</h2>
          <p className="text-xs text-slate-500 mb-4">
            Tick off each document as you get it ready. Items without &quot;(if applicable)&quot; must be uploaded
            with your eGP submission — scan or photograph them so they are ready to attach on egp.praz.org.zw.
            {reqSource && <span className="mt-1 block font-medium text-brand-700">This list includes the exact documents requested in the tender&rsquo;s own document: {reqSource}.</span>}
          </p>
          {!id.startsWith('direct-') && (
            <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3">
              <div className="min-w-0 flex-1 text-xs text-brand-800">
                <b>For the exact checklist:</b> download this tender&rsquo;s bidding document on eGP
                (&quot;My Opportunities&quot; &rarr; documents) and upload it here — we&rsquo;ll read what it asks for.
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-600 px-3 py-2 text-xs font-bold text-white hover:bg-brand-700">
                <Paperclip className="h-3.5 w-3.5" />
                {reqUpload === 'uploading' ? 'Reading document…' : 'Upload bidding document'}
                <input
                  type="file"
                  accept=".pdf,.txt,.html,.htm"
                  className="sr-only"
                  disabled={reqUpload === 'uploading'}
                  onChange={async (e) => {
                    const file = e.currentTarget.files?.[0]
                    e.currentTarget.value = ''
                    if (!file) return
                    setReqUpload('uploading')
                    setReqUploadMsg('')
                    try {
                      const form = new FormData()
                      form.append('file', file)
                      const r = await fetch(`/api/tenders/${tender!.id}/bid-requirements`, { method: 'POST', body: form })
                      const d = await r.json().catch(() => null)
                      if (r.ok && (d?.requirements?.length || d?.facts)) {
                        const f = d.facts as BidFacts | null
                        if (f) {
                          setFacts(f)
                          const qtyItems = f.specItems.filter((s) => s.quantity > 0)
                          if (qtyItems.length) {
                            setPrices((prev) =>
                              prev.every((p) => !p.unitPrice)
                                ? qtyItems.map((s) => ({ itemNo: s.itemNo, description: s.description, quantity: s.quantity, unit: 'Each', unitPrice: 0 }))
                                : prev,
                            )
                          }
                        }
                        setChecklist((prev) => {
                          let next = d.requirements?.length ? mergeTenderRequirements(prev, d.requirements) : prev
                          if (f?.bidValidityDays) {
                            next = next.map((i) => i.id === 'validity'
                              ? { ...i, label: `Bid validity declaration (${f.bidValidityDays} days — must be stated or the bid is disqualified)` } : i)
                          }
                          if (f?.deliveryDays) {
                            next = next.map((i) => i.id === 'delivery'
                              ? { ...i, label: `Delivery plan within ${f.deliveryDays} days of contract signature` } : i)
                          }
                          return next
                        })
                        setReqSource(d.sourceDoc ?? file.name)
                        setReqUpload('idle')
                      } else {
                        setReqUpload('error')
                        setReqUploadMsg(d?.error ?? 'Could not read requirements from that file.')
                      }
                    } catch {
                      setReqUpload('error')
                      setReqUploadMsg('Upload failed — try again.')
                    }
                  }}
                />
              </label>
              {reqUpload === 'error' && <p className="w-full text-xs text-red-600">{reqUploadMsg}</p>}
            </div>
          )}
          {facts && (
            <div className="mb-4 space-y-3">
              {(facts.bidValidityDays || facts.deliveryDays || facts.currency || facts.prazCategory || facts.copiesNote || facts.paymentTermsNote) && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                  <b className="text-slate-800">What the bidding document requires:</b>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5">
                    {facts.bidValidityDays ? <li>Bid validity <b>{facts.bidValidityDays} days</b> — state it explicitly</li> : null}
                    {facts.deliveryDays ? <li>Delivery within <b>{facts.deliveryDays} days</b> — state your period</li> : null}
                    {facts.currency ? <li>Price in <b>{facts.currency}</b></li> : null}
                    {facts.prazCategory ? <li>PRAZ registration category <b>{facts.prazCategory}</b></li> : null}
                    {facts.paymentTermsNote ? <li>{facts.paymentTermsNote}</li> : null}
                    {facts.copiesNote ? <li>{facts.copiesNote}</li> : null}
                    {facts.submissionChannel ? <li>Submit via {facts.submissionChannel}</li> : null}
                  </ul>
                </div>
              )}
              {!!facts.disqualifiers.length && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  <b className="inline-flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Deal-breakers — the document says:</b>
                  <ul className="mt-1 list-disc pl-5 space-y-0.5">
                    {facts.disqualifiers.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
              )}
              {!!facts.evaluationCriteria.length && (
                <details className="rounded-xl border border-brand-200 bg-white p-3 text-xs text-slate-700">
                  <summary className="cursor-pointer font-semibold text-brand-800">How your bid will be scored — {facts.evaluationCriteria.length} evaluation criteria from the document</summary>
                  <ol className="mt-2 list-decimal pl-5 space-y-1">
                    {facts.evaluationCriteria.map((s, i) => <li key={i}>{s}</li>)}
                  </ol>
                </details>
              )}
            </div>
          )}
          <div className="space-y-2">
            {checklist.map((item, i) => (
              <label key={item.id} className={cn('flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                item.checked ? 'border-brand-200 bg-brand-50' : 'border-slate-200 hover:border-slate-300')}>
                <input type="checkbox" checked={item.checked}
                  onChange={(e) => setChecklist((cl) => cl.map((x, j) => j === i ? { ...x, checked: e.target.checked } : x))}
                  className="accent-brand-600 w-4 h-4 mt-0.5" />
                <span>
                  <span className={cn('text-sm', item.checked ? 'text-brand-800 line-through' : 'text-slate-800')}>
                    {item.label}
                    {!item.required && <span className="text-slate-400"> (if applicable)</span>}
                  </span>
                  {item.hint && <span className="block text-xs text-slate-400 mt-0.5">{item.hint}</span>}
                </span>
              </label>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Paperclip className="h-4 w-4 text-brand-600" /> Supporting files for the ZIP package
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Optional: attach scanned certificates, receipts, bid security, brochures, CVs or other files. They will be placed in <code>Supporting-Documents/</code> inside the ZIP.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-200 bg-white px-3 py-2 text-xs font-bold text-brand-700 hover:bg-brand-50">
                <Paperclip className="h-3.5 w-3.5" /> Add files
                <input
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const selected = Array.from(e.currentTarget.files ?? [])
                    if (selected.length) {
                      setAttachments((current) => {
                        const existing = new Set(current.map((f) => `${f.name}:${f.size}:${f.lastModified}`))
                        return [...current, ...selected.filter((f) => !existing.has(`${f.name}:${f.size}:${f.lastModified}`))]
                      })
                    }
                    e.currentTarget.value = ''
                  }}
                />
              </label>
            </div>
            {attachments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {attachments.map((file, index) => (
                  <span key={`${file.name}-${file.size}-${file.lastModified}`} className="inline-flex max-w-full items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700">
                    <Paperclip className="h-3 w-3 shrink-0 text-slate-400" />
                    <span className="truncate">{file.name}</span>
                    <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setAttachments((current) => current.filter((_, i) => i !== index))}
                      className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-4">
            {checklist.filter((c) => c.required && c.checked).length}/{checklist.filter((c) => c.required).length} required items ready
            {attachments.length > 0 ? ` · ${attachments.length} supporting file${attachments.length === 1 ? '' : 's'} attached` : ''}
          </p>
        </Card>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <div className="no-print">
            <h2 className="font-semibold text-slate-800">Ready-to-Submit Package</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Review the checks below, then export the full ZIP package or a single combined document. You still submit everything yourself on the eGP portal.
            </p>
          </div>

          {validation.errors.length > 0 && (
            <Card className="p-4 border-red-200 bg-red-50 no-print">
              <h3 className="text-sm font-semibold text-red-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Missing Required Info — fix these before you can export
              </h3>
              <ul className="mt-2 space-y-2">
                {validation.errors.map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 text-sm text-red-800 bg-white/70 border border-red-100 rounded-lg px-3 py-2">
                    <span>• {e.text}</span>
                    <IssueAction issue={e} goToStep={setStep} tenderId={tender.id} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {validation.warnings.length > 0 && (
            <Card className="p-4 border-amber-200 bg-amber-50 no-print">
              <h3 className="text-sm font-semibold text-amber-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" /> Review Before Submitting
              </h3>
              <ul className="mt-2 space-y-2">
                {validation.warnings.map((w, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 text-sm text-amber-900 bg-white/70 border border-amber-100 rounded-lg px-3 py-2">
                    <span>• {w.text}</span>
                    <IssueAction issue={w} goToStep={setStep} tenderId={tender.id} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {validation.errors.length === 0 && validation.warnings.length === 0 && (
            <Card className="p-3 border-brand-200 bg-brand-50 no-print text-sm text-brand-800 inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" /> All checks passed — your package is ready to export.
            </Card>
          )}

          <Card className="p-4 no-print">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Archive className="h-4 w-4 text-brand-600" /> Full submission package
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Downloads every generated section as a separate Word-compatible file inside one ZIP package.
              Files attached in Step 3 are included under <code>Supporting-Documents/</code>.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {packageFiles.map((file) => (
                <div key={file.filename} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                  <div className="text-xs font-bold text-slate-800">{file.title}</div>
                  <div className="mt-0.5 text-[11px] leading-4 text-slate-500">{file.description}</div>
                </div>
              ))}
              <div className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2">
                <div className="text-xs font-bold text-brand-900">README.txt</div>
                <div className="mt-0.5 text-[11px] leading-4 text-brand-800">Submission instructions and checklist status.</div>
              </div>
              {attachments.length > 0 && (
                <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2">
                  <div className="text-xs font-bold text-sky-900">Supporting-Documents/</div>
                  <div className="mt-0.5 text-[11px] leading-4 text-sky-800">{attachments.length} attached file{attachments.length === 1 ? '' : 's'} included.</div>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-4 flex items-center gap-3 flex-wrap no-print">
            <button onClick={downloadPackage} disabled={validation.errors.length > 0 || zipping}
              title={validation.errors.length > 0 ? 'Fix the missing info above first' : 'Download all generated bid documents as one ZIP'}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed">
              {zipping ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />}
              Download Full Package (.zip)
            </button>
            <button onClick={() => window.print()} disabled={validation.errors.length > 0 || previewLoading || !docHtml}
              title={validation.errors.length > 0 ? 'Fix the missing info above first' : undefined}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 text-white text-sm font-semibold hover:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed">
              <Printer className="w-4 h-4" /> Print / Save as PDF
            </button>
            <button
              onClick={downloadWord}
              disabled={validation.errors.length > 0 || downloadingDoc}
              title={validation.errors.length > 0 ? 'Fix the missing info above first' : undefined}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed">
              {downloadingDoc ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Download Word (.doc)
            </button>
            <button onClick={finish} disabled={saveAction.pending || (configured && (loading || (!can('bids.create') && !can('bids.edit'))))}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-brand-200 text-brand-700 text-sm font-semibold hover:bg-brand-50 disabled:opacity-50">
              <CheckCircle2 className="w-4 h-4" /> Mark Ready & Save
            </button>
            {downloaded && (
              <div role="status" className="w-full flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span><b className="font-semibold">{downloaded}</b> downloaded — check your browser&apos;s Downloads folder.</span>
                <button type="button" onClick={() => setDownloaded('')} aria-label="Dismiss"
                  className="ml-auto shrink-0 text-emerald-600 hover:text-emerald-900">×</button>
              </div>
            )}
            {configured && saved && <p role="status" className="text-sm text-brand-700">Saved to My Bids.</p>}
            <WorkspaceError message={packageError || saveAction.error} />
            <p className="text-xs text-slate-400 ml-auto">Edit the exported file in Word before submitting on eGP.</p>
          </Card>
          <Card className="p-8 overflow-auto min-h-64">
            {previewLoading ? (
              <Spinner label="Generating the paid document preview…" />
            ) : docHtml ? (
              <div dangerouslySetInnerHTML={{ __html: docHtml }} />
            ) : (
              <div className="py-16 text-center text-sm text-slate-500">
                {packageError ? 'Fix the issue above, then return to this step.' : 'The generated document preview will appear here.'}
              </div>
            )}
          </Card>
        </div>
      )}

      <div className="no-print flex items-center justify-between">
        <button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <ArrowLeft className="w-4 h-4" /> Back
        </button>
        {step < STEPS.length - 1 && (
          <button onClick={() => setStep((s) => s + 1)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            Next <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )
}

// "Go back to Step X" button on a validation issue; issues with the last step
// (e.g. missing tender data) link back to the tender detail page instead.
function IssueAction({
  issue, goToStep, tenderId,
}: { issue: ValidationIssue; goToStep: (s: number) => void; tenderId: string }) {
  const cls =
    'shrink-0 text-xs font-medium px-2.5 py-1 rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 whitespace-nowrap'
  if (issue.step >= STEPS.length - 1) {
    return (
      <Link href={`/tenders/${tenderId}`} className={cls}>
        View tender details
      </Link>
    )
  }
  return (
    <button onClick={() => goToStep(issue.step)} className={cls}>
      Go back to Step {issue.step + 1}
    </button>
  )
}
