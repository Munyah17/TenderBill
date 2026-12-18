import { requirePermission } from '@/lib/auth'
import { workspaceBid } from '@/lib/server-bids'
import { type ProfileSummary } from '@/lib/workspace'
import { api, bodyObject, dbData, found, json, requiredText, uuid, type IdContext } from '@/lib/workspace-api'

export const GET = api(async (_request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.view')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  await workspaceBid(supabase, ctx, bidId)
  const comments = dbData(await supabase.from('bid_comments').select('*').eq('bid_id', bidId).order('created_at')) ?? []
  if (!comments.length) return json([])
  const ids = [...new Set(comments.map((comment) => comment.user_id))]
  const profiles = dbData(await supabase.from('profiles').select('id, full_name, email').in('id', ids)
    .overrideTypes<Pick<ProfileSummary, 'id' | 'full_name' | 'email'>[], { merge: false }>()) ?? []
  const authors = new Map(profiles.map(({ id, ...profile }) => [id, profile]))
  return json(comments.map((comment) => ({ ...comment, profiles: authors.get(comment.user_id) ?? null })))
})

export const POST = api(async (request: Request, { params }: IdContext) => {
  const result = await requirePermission('bids.view')
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const bidId = uuid((await params).id, 'id')
  const body = requiredText((await bodyObject(request)).body, 'body')
  await workspaceBid(supabase, ctx, bidId)
  return json(found(dbData(await supabase.from('bid_comments').insert({ bid_id: bidId, user_id: ctx.user.id, body })
    .select('*').single()), 'Comment'), 201)
})
