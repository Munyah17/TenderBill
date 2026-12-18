'use client'

import { useEffect, useState } from 'react'
import type { TenderSummary } from '@/lib/types'
import type { WorkspaceBid } from '@/lib/workspace'

export async function workspaceRequest<T>(path: string, options: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const response = await fetch(path, {
    method: options.method,
    headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
    cache: 'no-store',
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.error || 'Could not complete this request')
  return data as T
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Could not complete this request'
}

export function useWorkspaceData<T>(path: string | null) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    workspaceRequest<T>(path, { signal: controller.signal }).then((response) => {
      if (controller.signal.aborted) return
      setData(response)
      setError('')
    }).catch((error) => {
      if (!controller.signal.aborted) setError(errorMessage(error))
    })
    return () => controller.abort()
  }, [path, version])
  return { data, error, reload: () => setVersion((value) => value + 1) }
}

export function useWorkspaceAction() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    setPending(true)
    setError('')
    try {
      await action()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setPending(false)
    }
  }
  return { run, pending, error }
}

export async function saveWorkspaceBid(tender: TenderSummary, draft?: { currency: string; prices: unknown; checklist: unknown }) {
  const [existing] = await workspaceRequest<WorkspaceBid[]>(`/api/bids?tenderId=${encodeURIComponent(tender.id)}`)
  if (existing && !draft) return
  const summary = { tender_title: tender.title, tender_entity: tender.procuringEntity, tender_closing: tender.closingDate }
  if (existing) {
    const ready = existing.status === 'draft' || existing.status === 'preparing'
    await workspaceRequest(`/api/bids/${existing.id}`, { method: 'PATCH', body: { ...summary, ...draft, ...(ready && { status: 'in_review' }) } })
  } else {
    await workspaceRequest('/api/bids', {
      method: 'POST',
      body: { ...summary, ...draft, tender_id: tender.id, status: draft ? 'in_review' : 'preparing' },
    })
  }
}
