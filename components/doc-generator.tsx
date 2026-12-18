'use client'

import { useEffect, useMemo, useState } from 'react'
import { Database, Loader2, Plus, Printer, Save, Trash2, X } from 'lucide-react'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY } from '@/components/workspace-ui'
import {
  DOC_KIND_LABELS, docTotals, EMPTY_PAYLOAD, PRICE_REGIONS,
  type DocKind, type DocLineItem, type DocPayload, type GeneratedDoc, type PriceItem, type PriceRegion,
} from '@/lib/tools'
import { workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

const KIND_PREFIX: Record<DocKind, string> = { boq: 'BOQ', bom: 'BOM', invoice: 'INV', quotation: 'QTE' }
const HEADERS: Record<DocKind, [string, string, string, string, string]> = {
  boq: ['Item', 'Description', 'Unit', 'Qty', 'Rate'],
  bom: ['Item', 'Material / Part', 'Unit', 'Qty', 'Unit cost'],
  invoice: ['#', 'Description', 'Unit', 'Qty', 'Unit price'],
  quotation: ['#', 'Description', 'Unit', 'Qty', 'Unit price'],
}

const fmt = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function Field({ label, children, span }: { label: string; children: React.ReactNode; span?: boolean }) {
  return (
    <label className={cn('block text-sm font-medium text-slate-700', span && 'sm:col-span-2')}>
      {label}
      <div className="mt-1">{children}</div>
    </label>
  )
}

export function DocGenerator({ kind, saved, onSaved, onDeleted }: {
  kind: DocKind
  saved: GeneratedDoc[]
  onSaved: (doc: GeneratedDoc) => void
  onDeleted: (id: string) => void
}) {
  const [docId, setDocId] = useState<string | null>(null)
  const [p, setP] = useState<DocPayload>(() => ({
    ...EMPTY_PAYLOAD,
    docNumber: `${KIND_PREFIX[kind]}-${new Date().getFullYear()}-001`,
    docDate: new Date().toISOString().slice(0, 10),
    items: [{ description: '', unit: 'each', qty: 1, unitPrice: 0 }],
  }))
  const [region, setRegion] = useState<PriceRegion>('zw')
  const [picker, setPicker] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')

  const totals = useMemo(() => docTotals(p.items, p.vatEnabled, p.vatRate), [p.items, p.vatEnabled, p.vatRate])
  const set = (patch: Partial<DocPayload>) => setP((prev) => ({ ...prev, ...patch }))
  const setItem = (i: number, patch: Partial<DocLineItem>) =>
    setP((prev) => ({ ...prev, items: prev.items.map((it, x) => (x === i ? { ...it, ...patch } : it)) }))

  function load(doc: GeneratedDoc) {
    setDocId(doc.id)
    setP({ ...EMPTY_PAYLOAD, ...doc.payload })
  }

  function reset() {
    setDocId(null)
    setP({
      ...EMPTY_PAYLOAD,
      docNumber: `${KIND_PREFIX[kind]}-${new Date().getFullYear()}-001`,
      docDate: new Date().toISOString().slice(0, 10),
      items: [{ description: '', unit: 'each', qty: 1, unitPrice: 0 }],
    })
  }

  async function save() {
    setBusy('save')
    setError('')
    try {
      const title = p.docNumber || `${p.toName} ${DOC_KIND_LABELS[kind]}`.trim() || DOC_KIND_LABELS[kind]
      const doc = docId
        ? await workspaceRequest<GeneratedDoc>(`/api/generated-docs/${docId}`, { method: 'PATCH', body: { title, payload: p } })
        : await workspaceRequest<GeneratedDoc>('/api/generated-docs', { method: 'POST', body: { kind, title, payload: p } })
      setDocId(doc.id)
      onSaved(doc)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the document')
    } finally {
      setBusy('')
    }
  }

  async function remove(id: string) {
    setBusy(`del-${id}`)
    try {
      await workspaceRequest(`/api/generated-docs/${id}`, { method: 'DELETE' })
      if (docId === id) reset()
      onDeleted(id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the document')
    } finally {
      setBusy('')
    }
  }

  const [hNum, hDesc, hUnit, hQty, hPrice] = HEADERS[kind]

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* ============ editor ============ */}
      <div className="space-y-4">
        {!!saved.length && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Saved:</span>
            {saved.map((d) => (
              <span key={d.id} className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs',
                docId === d.id ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600')}>
                <button type="button" onClick={() => load(d)} className="font-medium hover:underline">{d.title || d.id.slice(0, 8)}</button>
                <button type="button" aria-label="Delete" disabled={busy === `del-${d.id}`} onClick={() => remove(d.id)} className="text-slate-400 hover:text-red-600">
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`${DOC_KIND_LABELS[kind]} number`}>
            <input className={WORKSPACE_INPUT} value={p.docNumber} onChange={(e) => set({ docNumber: e.target.value })} />
          </Field>
          <Field label="Date">
            <input type="date" className={WORKSPACE_INPUT} value={p.docDate} onChange={(e) => set({ docDate: e.target.value })} />
          </Field>
          {kind === 'invoice' && (
            <Field label="Due date">
              <input type="date" className={WORKSPACE_INPUT} value={p.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </Field>
          )}
          {kind === 'quotation' && (
            <Field label="Valid for (days)">
              <input type="number" min={0} className={WORKSPACE_INPUT} value={p.validityDays} onChange={(e) => set({ validityDays: e.target.value })} />
            </Field>
          )}
          <Field label="Currency">
            <select className={WORKSPACE_INPUT} value={p.currency} onChange={(e) => set({ currency: e.target.value })}>
              <option value="USD">USD</option><option value="ZWG">ZWG (ZiG)</option><option value="ZAR">ZAR</option><option value="CNY">CNY</option>
            </select>
          </Field>
          <Field label="From (your company)">
            <input className={WORKSPACE_INPUT} value={p.fromName} placeholder="Company name"
              onChange={(e) => set({ fromName: e.target.value })} />
          </Field>
          <Field label="From — address / contacts" span>
            <textarea rows={2} className={WORKSPACE_INPUT} value={p.fromDetails} placeholder="Address, phone, email…"
              onChange={(e) => set({ fromDetails: e.target.value })} />
          </Field>
          <Field label="Bill to / client">
            <input className={WORKSPACE_INPUT} value={p.toName} placeholder="Client name"
              onChange={(e) => set({ toName: e.target.value })} />
          </Field>
          <Field label="Client details" span>
            <textarea rows={2} className={WORKSPACE_INPUT} value={p.toDetails} placeholder="Address, contact person…"
              onChange={(e) => set({ toDetails: e.target.value })} />
          </Field>
        </div>

        {/* items editor */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">Line items</span>
            {(kind === 'boq' || kind === 'bom') && (
              <div className="flex items-center gap-2">
                <select aria-label="Estimate region" className={cn(WORKSPACE_INPUT, 'w-auto py-1.5 text-xs')}
                  value={region} onChange={(e) => setRegion(e.target.value as PriceRegion)}>
                  {PRICE_REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <button type="button" onClick={() => setPicker(true)}
                  className={cn(WORKSPACE_SECONDARY, 'inline-flex items-center gap-1.5 text-xs')}>
                  <Database className="size-3.5" /> Estimate database
                </button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            {p.items.map((item, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_64px_64px_90px_24px] items-center gap-1.5">
                <input className={WORKSPACE_INPUT} placeholder="Item description" value={item.description}
                  onChange={(e) => setItem(i, { description: e.target.value })} />
                <input className={WORKSPACE_INPUT} placeholder="Unit" value={item.unit}
                  onChange={(e) => setItem(i, { unit: e.target.value })} />
                <input type="number" min={0} step="any" className={WORKSPACE_INPUT} value={item.qty || ''}
                  onChange={(e) => setItem(i, { qty: parseFloat(e.target.value) || 0 })} />
                <input type="number" min={0} step="any" className={WORKSPACE_INPUT} value={item.unitPrice || ''}
                  onChange={(e) => setItem(i, { unitPrice: parseFloat(e.target.value) || 0 })} />
                <button type="button" aria-label="Remove item" disabled={p.items.length <= 1}
                  onClick={() => set({ items: p.items.filter((_, x) => x !== i) })}
                  className="text-slate-400 hover:text-red-600 disabled:opacity-30">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => set({ items: [...p.items, { description: '', unit: 'each', qty: 1, unitPrice: 0 }] })}
              className={cn(WORKSPACE_SECONDARY, 'inline-flex items-center gap-1.5 text-xs')}>
              <Plus className="size-3.5" /> Add row
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={p.vatEnabled} onChange={(e) => set({ vatEnabled: e.target.checked })} className="accent-brand-600" />
              VAT <input type="number" min={0} step="any" className={cn(WORKSPACE_INPUT, 'inline-block w-16 px-1.5 py-0.5 text-xs')}
                value={p.vatRate} onChange={(e) => set({ vatRate: parseFloat(e.target.value) || 0 })} />%
            </label>
          </div>
        </div>

        <Field label="Notes / terms" span>
          <textarea rows={3} className={WORKSPACE_INPUT} value={p.notes}
            placeholder="Payment terms, delivery terms, bank details…"
            onChange={(e) => set({ notes: e.target.value })} />
        </Field>

        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={save} disabled={Boolean(busy)}
            className={cn(WORKSPACE_BUTTON, 'inline-flex items-center gap-1.5')}>
            {busy === 'save' ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            {docId ? 'Update saved doc' : 'Save to workspace'}
          </button>
          <button type="button" onClick={() => window.print()}
            className={cn(WORKSPACE_SECONDARY, 'inline-flex items-center gap-1.5')}>
            <Printer className="size-4" /> Print / PDF
          </button>
          {docId && <button type="button" onClick={reset} className={WORKSPACE_SECONDARY}>New blank</button>}
        </div>
      </div>

      {/* ============ live preview / print area ============ */}
      <div className="min-w-0">
        <div id="print-area" className="rounded-xl border border-slate-200 bg-white p-8 text-slate-800 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-lg font-bold">{p.fromName || 'Your Company'}</div>
              <div className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{p.fromDetails}</div>
            </div>
            <div className="shrink-0 text-right">
              <div className="text-2xl font-extrabold uppercase tracking-wide text-brand-700">{DOC_KIND_LABELS[kind]}</div>
              <div className="mt-1 text-xs text-slate-500">
                {p.docNumber && <div>No: <b className="text-slate-700">{p.docNumber}</b></div>}
                {p.docDate && <div>Date: {p.docDate}</div>}
                {kind === 'invoice' && p.dueDate && <div>Due: {p.dueDate}</div>}
                {kind === 'quotation' && p.validityDays && <div>Valid: {p.validityDays} days</div>}
                <div>Currency: {p.currency}</div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4">
            <div className="text-xs font-semibold uppercase text-slate-400">Bill to</div>
            <div className="mt-1 text-sm font-semibold">{p.toName || '—'}</div>
            <div className="whitespace-pre-wrap text-xs text-slate-500">{p.toDetails}</div>
          </div>

          <div className="overflow-x-auto">
          <table className="mt-5 w-full text-sm">
            <thead>
              <tr className="border-b-2 border-slate-800 text-left text-xs uppercase text-slate-500">
                <th className="w-8 py-2">{hNum}</th>
                <th className="py-2 pr-2">{hDesc}</th>
                <th className="w-16 py-2 pr-2">{hUnit}</th>
                <th className="w-14 py-2 pr-2 text-right">{hQty}</th>
                <th className="w-24 py-2 pr-2 text-right">{hPrice}</th>
                <th className="w-24 py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {p.items.map((item, i) => (
                <tr key={i}>
                  <td className="py-2 align-top text-slate-400">{i + 1}</td>
                  <td className="py-2 pr-2 align-top">
                    {item.description || '—'}
                    {item.estimate && <span className="ml-1 rounded bg-sky-50 px-1 text-[10px] font-semibold text-sky-700">est.</span>}
                  </td>
                  <td className="py-2 pr-2 align-top">{item.unit}</td>
                  <td className="py-2 pr-2 text-right align-top">{item.qty || 0}</td>
                  <td className="py-2 pr-2 text-right align-top">{fmt(item.unitPrice || 0)}</td>
                  <td className="py-2 text-right align-top">{fmt(item.qty * item.unitPrice || 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <div className="mt-4 flex justify-end">
            <div className="w-56 space-y-1 text-sm">
              <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{p.currency} {fmt(totals.subtotal)}</span></div>
              {p.vatEnabled && (
                <div className="flex justify-between"><span className="text-slate-500">VAT {p.vatRate}%</span><span>{p.currency} {fmt(totals.vat)}</span></div>
              )}
              <div className="flex justify-between border-t-2 border-slate-800 pt-1.5 text-base font-bold">
                <span>Total</span><span>{p.currency} {fmt(totals.total)}</span>
              </div>
            </div>
          </div>

          {p.items.some((i) => i.estimate) && (
            <p className="mt-4 text-[10px] text-slate-400">
              Items marked “est.” use indicative market prices ({PRICE_REGIONS.find((r) => r.id === region)?.label}) from
              public data — verify current prices before submission.
            </p>
          )}
          {p.notes && <div className="mt-4 whitespace-pre-wrap border-t border-slate-200 pt-3 text-xs text-slate-600">{p.notes}</div>}
          <div className="mt-10 flex justify-end">
            <div className="w-56 border-t border-slate-400 pt-1.5 text-center text-xs text-slate-500">Authorised signature &amp; date</div>
          </div>
        </div>
      </div>

      {picker && <PricePicker region={region} onClose={() => setPicker(false)}
        onPick={(item) => {
          setP((prev) => ({
            ...prev,
            items: [...prev.items.filter((i) => i.description || i.unitPrice), {
              description: item.spec ? `${item.item} (${item.spec})` : item.item,
              unit: item.unit,
              qty: 1,
              unitPrice: region === 'zw' ? item.price_zw : region === 'za' ? item.price_za : item.price_cn,
              estimate: true,
            }],
          }))
          setPicker(false)
        }} />}
    </div>
  )
}

function PricePicker({ region, onPick, onClose }: {
  region: PriceRegion
  onPick: (item: PriceItem) => void
  onClose: () => void
}) {
  const [items, setItems] = useState<PriceItem[] | null>(null)
  const [q, setQ] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    workspaceRequest<PriceItem[]>('/api/price-items').then(setItems).catch((e) => setError(e.message))
  }, [])

  const filtered = (items ?? []).filter((i) =>
    !q || `${i.item} ${i.spec} ${i.category}`.toLowerCase().includes(q.toLowerCase()))

  return (
    <div role="dialog" aria-modal="true" aria-label="Price estimate database"
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className="max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div>
            <div className="text-sm font-bold text-slate-800">Estimate price database — {PRICE_REGIONS.find((r) => r.id === region)?.label}</div>
            <div className="text-[11px] text-slate-400">Indicative USD estimates from public data — always verify before quoting.</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"><X className="size-4 text-slate-500" /></button>
        </div>
        <div className="border-b border-slate-100 px-4 py-2">
          <input autoFocus placeholder="Search items…" value={q} onChange={(e) => setQ(e.target.value)}
            className={cn(WORKSPACE_INPUT, 'py-1.5 text-sm')} />
        </div>
        <div className="max-h-[55vh] overflow-y-auto">
          {error && <p className="p-4 text-sm text-red-600">{error}</p>}
          {!items && !error && <p className="p-4 text-sm text-slate-400">Loading estimates…</p>}
          {filtered.map((item) => (
            <button key={item.id} type="button" onClick={() => onPick(item)}
              className="flex w-full items-center justify-between gap-3 border-b border-slate-50 px-4 py-2.5 text-left hover:bg-brand-50">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-800">{item.item}</span>
                <span className="block truncate text-xs text-slate-500">{item.spec} · {item.unit}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold text-brand-700">
                ${fmt(region === 'zw' ? item.price_zw : region === 'za' ? item.price_za : item.price_cn)}
              </span>
            </button>
          ))}
          {items && !filtered.length && <p className="p-4 text-sm text-slate-400">No items match.</p>}
        </div>
      </div>
    </div>
  )
}
