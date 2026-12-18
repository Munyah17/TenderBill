import { NextResponse } from 'next/server'
import { requireAuth } from '@/lib/auth'
import { isPro } from '@/lib/permissions'
import { api, ApiError, dbData, found, scopeWorkspace, uuid, type IdContext } from '@/lib/workspace-api'

const BUCKET = 'documents'

// GET: redirect to a short-lived signed URL for the stored file. Scoped to
// the active workspace and gated to paid tiers — the same rule as uploads.
export const GET = api(async (_request: Request, { params }: IdContext) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const id = uuid((await params).id, 'id')

  const doc = found(dbData(await scopeWorkspace(supabase.from('documents')
    .select('id, storage_path, file_name'), ctx).eq('id', id).maybeSingle()), 'Document')
  if (!doc.storage_path) throw new ApiError(404, 'No file stored for this document')
  if (!isPro(ctx)) {
    throw new ApiError(402, 'File storage is a Pro feature — upgrade to access stored documents')
  }

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60, {
    download: doc.file_name || true,
  })
  if (error || !data?.signedUrl) throw new ApiError(502, `Could not sign the download URL: ${error?.message}`)
  return NextResponse.redirect(data.signedUrl)
})
