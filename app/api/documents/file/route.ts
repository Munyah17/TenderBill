import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission, isPro } from '@/lib/permissions'
import { DOCUMENT_TYPES, type DocumentType } from '@/lib/workspace'
import { api, ApiError, date, dbData, fields, found, json, nullable, requiredText, scopeWorkspace, text, uuid } from '@/lib/workspace-api'

const BUCKET = 'documents'
const MAX_BYTES = 10 * 1024 * 1024
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'image/png', 'image/jpeg', 'image/webp',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain', 'text/csv',
])

const docFields = {
  doc_type: (value: unknown, key: string) => {
    const type = Object.keys(DOCUMENT_TYPES).find((t) => t === value)
    if (!type) throw new ApiError(400, `Invalid ${key}`)
    return type as DocumentType
  },
  name: text,
  reference: text,
  issued_on: nullable(date),
  expires_on: nullable(date),
}

// POST multipart form-data: upload a file into the vault. Either `doc_id`
// (attach/replace on an existing entry) or the document metadata fields
// (creates a new entry). Paid workspaces only.
export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  if (!hasPermission(ctx, 'docs.upload')) throw new ApiError(403, 'Permission denied')
  if (!isPro(ctx)) {
    throw new ApiError(402, 'File storage is a Pro feature — upgrade to keep documents on file')
  }

  const form = await request.formData().catch(() => null)
  if (!form) throw new ApiError(400, 'Expected multipart form data')
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) throw new ApiError(400, 'file is required')
  if (file.size > MAX_BYTES) throw new ApiError(400, 'Files are limited to 10 MB')
  if (file.type && !ALLOWED_TYPES.has(file.type)) {
    throw new ApiError(400, 'Unsupported file type — use PDF, images or Office documents')
  }

  const meta = fields(Object.fromEntries(form), docFields)
  const scope = ctx.activeOrgId ? `org-${ctx.activeOrgId}` : `user-${ctx.user.id}`
  const fileFields = {
    file_name: file.name.slice(0, 255),
    file_size: file.size,
    file_type: file.type || 'application/octet-stream',
  }

  // Attach to an existing vault entry (must live in this workspace scope),
  // or create a new entry first.
  let docId: string
  const docIdRaw = form.get('doc_id')
  if (typeof docIdRaw === 'string' && docIdRaw) {
    docId = uuid(docIdRaw, 'doc_id')
    found(dbData(await scopeWorkspace(supabase.from('documents').select('id'), ctx)
      .eq('id', docId).maybeSingle()), 'Document')
  } else {
    const name = requiredText(meta.name ?? form.get('name'), 'name')
    const doc = found(dbData(await supabase.from('documents').insert({
      ...meta,
      name,
      org_id: ctx.activeOrgId,
      user_id: ctx.user.id,
    }).select('*').single()), 'Document')
    docId = doc.id
  }

  const path = `${scope}/${docId}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: true,
  })
  if (error) throw new ApiError(502, `File upload failed: ${error.message}`)

  const doc = found(dbData(await supabase.from('documents')
    .update({ storage_path: path, ...fileFields }).eq('id', docId).select('*').maybeSingle()), 'Document')
  await logAudit({
    orgId: ctx.activeOrgId, userId: ctx.user.id,
    action: 'document.file.uploaded', entity: 'document', entityId: docId,
    meta: { file_name: fileFields.file_name, file_size: fileFields.file_size },
  })
  return json(doc, 201)
})
