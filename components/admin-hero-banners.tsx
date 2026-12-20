'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from 'lucide-react'
import { HeroSlider } from '@/components/hero-slider'
import { Card, Spinner } from '@/components/ui'
import { WORKSPACE_BUTTON, WORKSPACE_INPUT, WORKSPACE_SECONDARY, WORKSPACE_TABLE, WorkspaceError } from '@/components/workspace-ui'
import type { HeroBanner } from '@/lib/workspace'
import { useWorkspaceAction, useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'

type BannerForm = {
  id: string
  eyebrow: string
  title: string
  subtitle: string
  primary_label: string
  primary_href: string
  secondary_label: string
  secondary_href: string
  image_alt: string
  image_url: string | null
  is_active: boolean
}

const EMPTY_FORM: BannerForm = {
  id: '',
  eyebrow: '',
  title: '',
  subtitle: '',
  primary_label: '',
  primary_href: '',
  secondary_label: '',
  secondary_href: '',
  image_alt: '',
  image_url: null,
  is_active: true,
}

function formFromBanner(banner: HeroBanner): BannerForm {
  return {
    id: banner.id,
    eyebrow: banner.eyebrow,
    title: banner.title,
    subtitle: banner.subtitle,
    primary_label: banner.primary_label,
    primary_href: banner.primary_href,
    secondary_label: banner.secondary_label,
    secondary_href: banner.secondary_href,
    image_alt: banner.image_alt,
    image_url: banner.image_url,
    is_active: banner.is_active,
  }
}

function previewBanner(form: BannerForm): HeroBanner {
  return {
    id: form.id || 'preview',
    eyebrow: form.eyebrow,
    title: form.title || 'Banner preview',
    subtitle: form.subtitle,
    primary_label: form.primary_label,
    primary_href: form.primary_href,
    secondary_label: form.secondary_label,
    secondary_href: form.secondary_href,
    image_url: form.image_url,
    image_alt: form.image_alt,
    is_active: form.is_active,
    sort_order: 1,
  }
}

export function AdminHeroBanners() {
  const { data, error, reload } = useWorkspaceData<HeroBanner[]>('/api/admin/hero-banners')
  const action = useWorkspaceAction()
  const [form, setForm] = useState<BannerForm>(EMPTY_FORM)
  const [file, setFile] = useState<File | null>(null)
  const banners = data ?? []
  const activeCount = banners.filter((banner) => banner.is_active).length
  const editing = Boolean(form.id)

  function setField<K extends keyof BannerForm>(key: K, value: BannerForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function resetForm() {
    setForm(EMPTY_FORM)
    setFile(null)
  }

  function save() {
    void action.run(async () => {
      const body = {
        eyebrow: form.eyebrow,
        title: form.title,
        subtitle: form.subtitle,
        primary_label: form.primary_label,
        primary_href: form.primary_href,
        secondary_label: form.secondary_label,
        secondary_href: form.secondary_href,
        image_alt: form.image_alt,
        is_active: form.is_active,
      }
      const saved = form.id
        ? await workspaceRequest<HeroBanner>('/api/admin/hero-banners', { method: 'PATCH', body: { id: form.id, ...body } })
        : await workspaceRequest<HeroBanner>('/api/admin/hero-banners', { method: 'POST', body })
      setForm(formFromBanner(saved))
      reload()
    })
  }

  function uploadImage() {
    if (!form.id || !file) return
    void action.run(async () => {
      const body = new FormData()
      body.set('banner_id', form.id)
      body.set('image_alt', form.image_alt)
      body.set('file', file)
      const response = await fetch('/api/admin/hero-banners/file', { method: 'POST', body })
      const data = await response.json().catch(() => null)
      if (!response.ok) throw new Error(data?.error || 'Could not upload the banner image')
      setForm(formFromBanner(data as HeroBanner))
      setFile(null)
      reload()
    })
  }

  function removeImage(banner: HeroBanner) {
    void action.run(async () => {
      await workspaceRequest('/api/admin/hero-banners', { method: 'PATCH', body: { action: 'remove_image', id: banner.id } })
      if (form.id === banner.id) setField('image_url', null)
      reload()
    })
  }

  function move(banner: HeroBanner, direction: 'up' | 'down') {
    void action.run(async () => {
      await workspaceRequest('/api/admin/hero-banners', { method: 'PATCH', body: { action: 'move', id: banner.id, direction } })
      reload()
    })
  }

  function toggleActive(banner: HeroBanner) {
    void action.run(async () => {
      await workspaceRequest('/api/admin/hero-banners', { method: 'PATCH', body: { id: banner.id, is_active: !banner.is_active } })
      reload()
    })
  }

  function remove(banner: HeroBanner) {
    if (!window.confirm(`Delete the hero banner “${banner.title}”?`)) return
    void action.run(async () => {
      await workspaceRequest('/api/admin/hero-banners', { method: 'DELETE', body: { id: banner.id } })
      if (form.id === banner.id) resetForm()
      reload()
    })
  }

  return (
    <div className="space-y-5">
      <WorkspaceError message={error || action.error} />
      {!data && !error ? <Spinner label="Loading hero banners…" /> : null}
      {data ? (
        <>
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Homepage hero banners</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Manage the large rotating banner. Up to 10 slides can be active; smaller right cards stay fixed.
                </p>
              </div>
              <span className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                {activeCount}/10 active
              </span>
            </div>
            {!banners.length ? (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                No banners configured — the default Tender Bill hero is shown.
              </p>
            ) : null}
          </Card>

          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-semibold text-slate-900">{editing ? 'Edit banner' : 'New banner'}</h3>
              {editing ? <button type="button" className={WORKSPACE_SECONDARY} onClick={resetForm}>Cancel edit</button> : null}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <label className="block text-sm font-medium text-slate-700">
                  Eyebrow
                  <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={80} value={form.eyebrow}
                    onChange={(event) => setField('eyebrow', event.target.value)} placeholder="Zimbabwe eGP tender workspace" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Headline *
                  <textarea className={`${WORKSPACE_INPUT} mt-1`} rows={3} maxLength={160} required value={form.title}
                    onChange={(event) => setField('title', event.target.value)} placeholder={"Don't just find a tender.\nWin the bid."} />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Description
                  <textarea className={`${WORKSPACE_INPUT} mt-1`} rows={4} maxLength={500} value={form.subtitle}
                    onChange={(event) => setField('subtitle', event.target.value)} placeholder="Short supporting banner copy" />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Primary label
                    <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={60} value={form.primary_label}
                      onChange={(event) => setField('primary_label', event.target.value)} placeholder="Start bidding" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Primary link
                    <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={500} value={form.primary_href}
                      onChange={(event) => setField('primary_href', event.target.value)} placeholder="/register" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Secondary label
                    <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={60} value={form.secondary_label}
                      onChange={(event) => setField('secondary_label', event.target.value)} placeholder="Browse live tenders" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Secondary link
                    <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={500} value={form.secondary_href}
                      onChange={(event) => setField('secondary_href', event.target.value)} placeholder="/tenders" />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Image alt text
                  <input className={`${WORKSPACE_INPUT} mt-1`} maxLength={200} value={form.image_alt}
                    onChange={(event) => setField('image_alt', event.target.value)} placeholder="Describe the banner image" />
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input type="checkbox" checked={form.is_active} disabled={action.pending || (!form.is_active && activeCount >= 10)}
                    onChange={(event) => setField('is_active', event.target.checked)} />
                  Active on homepage
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={WORKSPACE_BUTTON} disabled={action.pending || !form.title.trim()} onClick={save}>
                    {editing ? 'Save banner' : 'Create banner'}
                  </button>
                  {!editing ? <button type="button" className={WORKSPACE_SECONDARY} onClick={resetForm}>Clear</button> : null}
                </div>
              </div>
              <div className="space-y-3">
                <HeroSlider banners={[previewBanner(form)]} signedIn={false} />
                {editing ? (
                  <div className="rounded-xl border border-slate-200 p-3">
                    <label className="block text-sm font-medium text-slate-700">
                      Banner image
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-2 block w-full text-sm text-slate-600"
                        onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                    </label>
                    <p className="mt-2 text-xs text-slate-500">PNG, JPEG or WebP, up to 5 MB.</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`}
                        disabled={action.pending || !file} onClick={uploadImage}>
                        <ImagePlus className="size-4" /> Upload image
                      </button>
                      {form.image_url ? (
                        <button type="button" className={WORKSPACE_SECONDARY} disabled={action.pending}
                          onClick={() => void action.run(async () => {
                            await workspaceRequest('/api/admin/hero-banners', { method: 'PATCH', body: { action: 'remove_image', id: form.id } })
                            setField('image_url', null)
                            reload()
                          })}>
                          Remove image
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                    Create the banner first, then upload its image.
                  </p>
                )}
              </div>
            </div>
          </Card>

          <Card className="overflow-x-auto">
            <table className={WORKSPACE_TABLE}>
              <thead className="bg-slate-50"><tr><th>Banner</th><th>Order</th><th>Status</th><th>Image</th><th /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {banners.map((banner, index) => (
                  <tr key={banner.id} className="align-middle">
                    <td className="min-w-64 font-medium">
                      {banner.title}
                      <span className="block max-w-md truncate text-xs font-normal text-slate-500">{banner.subtitle || banner.eyebrow}</span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <span className="w-7 text-sm text-slate-600">{banner.sort_order}</span>
                        <button type="button" aria-label={`Move ${banner.title} up`} className={WORKSPACE_SECONDARY}
                          disabled={action.pending || index === 0} onClick={() => move(banner, 'up')}>
                          <ArrowUp className="size-4" />
                        </button>
                        <button type="button" aria-label={`Move ${banner.title} down`} className={WORKSPACE_SECONDARY}
                          disabled={action.pending || index === banners.length - 1} onClick={() => move(banner, 'down')}>
                          <ArrowDown className="size-4" />
                        </button>
                      </div>
                    </td>
                    <td>
                      <button type="button" className={WORKSPACE_SECONDARY} disabled={action.pending || (!banner.is_active && activeCount >= 10)}
                        onClick={() => toggleActive(banner)}>
                        {banner.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td>
                      {banner.image_url ? (
                        <img src={banner.image_url} alt="" className="h-12 w-20 rounded-lg object-cover" />
                      ) : (
                        <span className="text-xs text-slate-400">Default art</span>
                      )}
                    </td>
                    <td>
                      <div className="flex justify-end gap-2">
                        <button type="button" className={WORKSPACE_SECONDARY} disabled={action.pending}
                          onClick={() => setForm(formFromBanner(banner))}>
                          Edit
                        </button>
                        <button type="button" aria-label={`Delete ${banner.title}`} className={WORKSPACE_SECONDARY}
                          disabled={action.pending} onClick={() => remove(banner)}>
                          <Trash2 className="size-4 text-red-600" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      ) : null}
    </div>
  )
}
