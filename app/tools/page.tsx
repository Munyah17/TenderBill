'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Crown, FileSpreadsheet, Wrench } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Card, Spinner } from '@/components/ui'
import { WorkspaceError, WorkspaceNotice, WorkspaceTabs, WORKSPACE_BUTTON } from '@/components/workspace-ui'
import { DocGenerator } from '@/components/doc-generator'
import { DOC_KIND_LABELS, type DocKind, type GeneratedDoc } from '@/lib/tools'
import { useWorkspaceData } from '@/lib/workspace-client'

const KINDS = Object.keys(DOC_KIND_LABELS) as DocKind[]
const TABS = KINDS.map((id) => ({ id, label: DOC_KIND_LABELS[id] }))

export default function ToolsPage() {
  const { configured, auth, loading, isPro } = useAuth()
  return (
    <div className="workspace-container space-y-5">
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
        <Wrench className="size-6" /> Document Generators
      </h1>
      {!configured ? (
        <WorkspaceNotice title="Supabase configuration required">The document generators need Supabase — configure it to continue.</WorkspaceNotice>
      ) : loading ? <Spinner /> : !auth.user ? (
        <WorkspaceNotice title="Sign in required">
          <Link href="/login?next=/tools" className="text-brand-700 underline">Sign in</Link> to use the generators.
        </WorkspaceNotice>
      ) : !isPro ? (
        <Card className="p-8 text-center space-y-3">
          <Crown className="mx-auto size-10 text-amber-500" />
          <h2 className="text-lg font-bold text-slate-900">Document generators are a Pro feature</h2>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            Generate Bills of Quantities, Bills of Materials, invoices and quotations — with indicative
            market prices for Zimbabwe, South Africa and China pulled into your line items.
          </p>
          <Link href="/upgrade" className={`${WORKSPACE_BUTTON} inline-block`}>Upgrade to Pro</Link>
        </Card>
      ) : <ToolsHub key={`${auth.user.id}:${auth.activeOrgId}`} />}
    </div>
  )
}

function ToolsHub() {
  const [tab, setTab] = useState<DocKind>('quotation')
  const { data, error, reload } = useWorkspaceData<GeneratedDoc[]>('/api/generated-docs')

  const saved = (data ?? []).filter((d) => d.kind === tab)
  const upsert = (doc: GeneratedDoc) => reload()
  const remove = () => reload()

  return (
    <>
      <p className="flex items-start gap-2 text-sm text-slate-600">
        <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-brand-600" />
        Draft, save and print professional documents. BoQ and BoM items can be pre-priced from the
        estimate database (Zimbabwe / South Africa / China) — estimates are indicative, always verify.
      </p>
      <WorkspaceTabs items={TABS} selected={tab} onChange={setTab} />
      <WorkspaceError message={error} />
      <DocGenerator key={tab} kind={tab} saved={saved} onSaved={upsert} onDeleted={remove} />
    </>
  )
}
