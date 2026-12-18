import { requirePermission } from '@/lib/auth'
import { checkAssignee, workspaceBid } from '@/lib/server-bids'
import { api, bodyObject, date, dbData, fields, flag, found, json, nonempty, nullable, requiredText, uuid, type IdContext } from '@/lib/workspace-api'

const taskFields = { title: requiredText, due_date: nullable(date), assignee: nullable(uuid) }

export const GET = api(async (_request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.view')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  await workspaceBid(supabase, ctx, bidId)
  return json(dbData(await supabase.from('bid_tasks').select('*').eq('bid_id', bidId).order('created_at')) ?? [])
})

export const POST = api(async (request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.edit')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  const body = await bodyObject(request)
  const values = fields(body, taskFields)
  const title = requiredText(body.title, 'title')
  await Promise.all([workspaceBid(supabase, ctx, bidId), checkAssignee(ctx, supabase, values.assignee)])
  const task = found(dbData(await supabase.from('bid_tasks').insert({
    ...values, title, bid_id: bidId, created_by: ctx.user.id,
  }).select('*').single()), 'Task')
  return json(task, 201)
})

export const PATCH = api(async (request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.edit')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  const body = await bodyObject(request)
  const taskId = uuid(body.taskId, 'taskId')
  const update = nonempty(fields(body, { ...taskFields, done: flag }))
  await Promise.all([workspaceBid(supabase, ctx, bidId), checkAssignee(ctx, supabase, update.assignee)])
  return json(found(dbData(await supabase.from('bid_tasks').update(update).eq('bid_id', bidId)
    .eq('id', taskId).select('*').maybeSingle()), 'Task'))
})

export const DELETE = api(async (request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.edit')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  const taskId = uuid((await bodyObject(request)).taskId, 'taskId')
  await workspaceBid(supabase, ctx, bidId)
  found(dbData(await supabase.from('bid_tasks').delete().eq('bid_id', bidId).eq('id', taskId).select('id').maybeSingle()), 'Task')
  return json({ ok: true })
})
