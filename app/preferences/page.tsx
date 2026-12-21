'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Check, Crown, Loader2, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { OTHER_LABELS, PRIORITY_CATEGORIES } from '@/lib/categories'
import { categoryLabel } from '@/components/ui'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WORKSPACE_BUTTON, WORKSPACE_INPUT } from '@/components/workspace-ui'
import { EMPTY_PREFERENCES, PROCUREMENT_TYPES, type TenderPreferences } from '@/lib/tools'
import { useWorkspaceData, workspaceRequest } from '@/lib/workspace-client'
import { cn } from '@/lib/utils'

export default function PreferencesPage() {
  const { configured, auth, loading, isPro } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
        <SlidersHorizontal className="size-6" /> Tender Preferences
      </h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">Preferences need Supabase — configure it to continue.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user ? (
        <WorkspaceNotice title="Sign in required">
          <Link href="/login?next=/preferences" className="text-brand-700 underline">Sign in</Link> to set your tender preferences.
        </WorkspaceNotice>
      ) : !isPro ? (
        <Card className="p-8 text-center space-y-3">
          <Crown className="mx-auto size-10 text-amber-500" />
          <h2 className="text-lg font-bold text-slate-900">Personalised matching is a Pro feature</h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Tell Tenderpreneur your industries, procurement types and keywords — your dashboard then shows
            only the tenders that matter to you, saving hours of searching through listings.
          </p>
          <Link href="/upgrade" className={`${WORKSPACE_BUTTON} inline-block`}>Upgrade to Pro</Link>
        </Card>
      ) : <PreferencesForm key={auth.user.id} />}
    </div>
  )
}

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
}

function PreferencesForm() {
  const { data, error } = useWorkspaceData<TenderPreferences>('/api/preferences')
  const [prefs, setPrefs] = useState<TenderPreferences>(EMPTY_PREFERENCES)
  const [keyword, setKeyword] = useState('')
  const [pending, setPending] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => { if (data) setPrefs(data) }, [data])

  function addKeyword() {
    const value = keyword.trim().toLowerCase()
    if (value && !prefs.keywords.includes(value) && prefs.keywords.length < 30) {
      setPrefs({ ...prefs, keywords: [...prefs.keywords, value] })
    }
    setKeyword('')
  }

  async function save() {
    setPending(true)
    setSaveError('')
    setSaved(false)
    try {
      await workspaceRequest('/api/preferences', { method: 'PUT', body: prefs })
      setSaved(true)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save preferences')
    } finally {
      setPending(false)
    }
  }

  if (!data && !error) return <Spinner label="Loading preferences…" />

  const chip = (active: boolean) => cn(
    'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
    active ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50',
  )

  return (
    <>
      <WorkspaceError message={error || saveError} />
      {saved && <p role="status" className="flex items-center gap-1.5 text-sm font-medium text-brand-700"><Check className="size-4" /> Preferences saved — your dashboard feed is updated.</p>}

      <Card className="space-y-6 p-6">
        <p className="flex items-start gap-2 text-sm text-slate-600">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-brand-600" />
          Pick what you supply or do — tenders matching these appear at the top of your dashboard feed.
        </p>

        <div>
          <h2 className="text-sm font-semibold text-slate-800">Industries &amp; sectors</h2>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">What does your business supply or deliver?</p>
          <div className="flex flex-wrap gap-2">
            {PRIORITY_CATEGORIES.map((c) => (
              <button key={c.id} type="button" aria-pressed={prefs.categories.includes(c.id)}
                onClick={() => setPrefs({ ...prefs, categories: toggle(prefs.categories, c.id) })}
                className={chip(prefs.categories.includes(c.id))}>
                {c.label}
              </button>
            ))}
            {Object.entries(OTHER_LABELS).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={prefs.categories.includes(id)}
                onClick={() => setPrefs({ ...prefs, categories: toggle(prefs.categories, id) })}
                className={chip(prefs.categories.includes(id))}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-slate-800">Procurement types</h2>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">The kind of tenders you usually bid on.</p>
          <div className="flex flex-wrap gap-2">
            {PROCUREMENT_TYPES.map((t) => (
              <button key={t.id} type="button" aria-pressed={prefs.types.includes(t.id)}
                onClick={() => setPrefs({ ...prefs, types: toggle(prefs.types, t.id) })}
                className={chip(prefs.types.includes(t.id))}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-slate-800">Keywords</h2>
          <p className="mb-3 mt-0.5 text-xs text-slate-500">
            Specific products, brands or entities — e.g. <i>laptop</i>, <i>CCTV</i>, <i>ZESA</i>. Press Enter or comma to add.
          </p>
          <div className="flex items-center gap-2">
            <input className={`${WORKSPACE_INPUT} max-w-sm`} value={keyword} placeholder="Add a keyword…"
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addKeyword() }
              }} />
            <button type="button" onClick={addKeyword} className={WORKSPACE_BUTTON}>Add</button>
          </div>
          {!!prefs.keywords.length && (
            <div className="mt-3 flex flex-wrap gap-2">
              {prefs.keywords.map((k) => (
                <span key={k} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800">
                  {k}
                  <button type="button" aria-label={`Remove ${k}`}
                    onClick={() => setPrefs({ ...prefs, keywords: prefs.keywords.filter((x) => x !== k) })}>
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
          <button type="button" onClick={save} disabled={pending}
            className={`${WORKSPACE_BUTTON} inline-flex items-center gap-2`}>
            {pending && <Loader2 className="size-4 animate-spin" />} Save preferences
          </button>
          <span className="text-xs text-slate-400">
            {prefs.categories.length + prefs.types.length + prefs.keywords.length === 0
              ? 'No preferences set — your feed shows all priority matches.'
              : `Matching on ${prefs.categories.length} industries, ${prefs.types.length} types, ${prefs.keywords.length} keywords.`}
          </span>
        </div>
      </Card>
    </>
  )
}
