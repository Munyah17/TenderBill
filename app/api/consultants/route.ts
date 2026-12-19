import { logAudit, requireAuth } from '@/lib/auth'
import { hasPermission } from '@/lib/permissions'
import { api, ApiError, bodyObject, dbData, fields, found, json, requiredText, text } from '@/lib/workspace-api'

const profileFields = {
  display_name: text,
  specialisation: text,
  rate_notes: text,
}

// Staff see the full roster; everyone else sees only their own application —
// consultants are never publicly browsable (two-way gating).
export const GET = api(async () => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const staffView = hasPermission(ctx, 'admin.users') || hasPermission(ctx, 'admin.support')
  const query = supabase.from('consultant_profiles').select('*').order('created_at', { ascending: false })
  return json(dbData(await (staffView ? query : query.eq('user_id', ctx.user.id))) ?? [])
})

// Apply (or update an application) to join the consultant network.
export const POST = api(async (request: Request) => {
  const result = await requireAuth()
  if (!result.ok) return result.response
  const { ctx, supabase } = result
  const body = await bodyObject(request)

  const existing = dbData(await supabase.from('consultant_profiles')
    .select('status').eq('user_id', ctx.user.id).maybeSingle())
  if (existing?.status === 'suspended') {
    throw new ApiError(403, 'Your consultant membership is suspended. Contact support.')
  }

  const row = found(dbData(await supabase.from('consultant_profiles').upsert({
    ...fields(body, profileFields),
    user_id: ctx.user.id,
    display_name: requiredText(body.display_name ?? ctx.user.fullName, 'display_name'),
    specialisation: requiredText(body.specialisation, 'specialisation'),
    // Verified consultants stay verified when they update their profile
    status: existing?.status === 'verified' ? 'verified' : 'pending',
    updated_at: new Date().toISOString(),
  }).select('*').single()), 'Consultant profile')
  await logAudit({
    userId: ctx.user.id, action: 'consultant.applied',
    entity: 'consultant_profile', entityId: ctx.user.id,
    meta: { specialisation: row.specialisation },
  })
  return json(row, existing ? 200 : 201)
})
