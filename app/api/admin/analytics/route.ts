import { requirePermission } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { api, ApiError, json } from '@/lib/workspace-api'

// Super-admin marketing console: aggregate analytics + captured leads.
// Stats need admin.users; the leads table additionally contains PII so the
// same permission gates it. All DB access is service-role.
export const GET = api(async (request: Request) => {
  const result = await requirePermission('admin.users')
  if (!result.ok) return result.response
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'Supabase service role is not configured')

  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 30))

  const [summary, leads, signups, sessions] = await Promise.all([
    client.rpc('admin_analytics_summary', { p_days: days }),
    client.from('lead_captures').select('*').order('created_at', { ascending: false }).limit(200),
    client.from('profiles').select('id, created_at')
      .gte('created_at', new Date(Date.now() - days * 86_400_000).toISOString()),
    client.from('analytics_sessions')
      .select('session_id, visitor_id, user_id, started_at, last_seen, page_views, landing_path, referrer_host, utm, device, browser, os, country, is_new_visitor')
      .order('last_seen', { ascending: false })
      .limit(50),
  ])
  if (summary.error) throw new ApiError(502, 'Could not load analytics')
  if (leads.error || signups.error || sessions.error) throw new ApiError(502, 'Could not load analytics')

  // Signups per day + attach user names to recent sessions.
  const signupsByDay = new Map<string, number>()
  for (const p of signups.data ?? []) {
    const day = String(p.created_at).slice(0, 10)
    signupsByDay.set(day, (signupsByDay.get(day) ?? 0) + 1)
  }
  const userIds = [...new Set((sessions.data ?? []).map((s) => s.user_id).filter(Boolean))] as string[]
  const { data: named } = userIds.length
    ? await client.from('profiles').select('id, full_name, email').in('id', userIds)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] }
  const names = new Map((named ?? []).map((p) => [p.id, p.full_name || p.email || p.id.slice(0, 8)]))

  return json({
    summary: summary.data,
    leads: leads.data ?? [],
    signupsByDay: [...signupsByDay.entries()].map(([day, count]) => ({ day, count })),
    recentSessions: (sessions.data ?? []).map((s) => ({
      ...s,
      user_label: s.user_id ? names.get(s.user_id) ?? 'Registered user' : null,
    })),
  })
})
