import { requireApiKey } from '@/lib/api-keys'
import { api, json } from '@/lib/workspace-api'

export const dynamic = 'force-dynamic'

export const GET = api(async (request: Request) => {
  const result = await requireApiKey(request, 'read')
  if (!result.ok) return result.response
  return json({
    version: 'v1',
    workspace: result.ctx.activeOrgId
      ? { type: 'organization', id: result.ctx.activeOrgId, name: result.ctx.memberships[0]?.orgName }
      : { type: 'personal', id: result.ctx.user.id },
    scopes: result.apiKey.scopes,
    endpoints: [
      'GET /api/v1/tenders',
      'POST /api/v1/tenders',
      'GET /api/v1/tenders/{id}',
      'GET /api/v1/awards',
      'GET /api/v1/bids',
      'GET /api/v1/documents',
      'GET /api/v1/generated-docs',
      'GET /api/v1/generated-docs/{id}',
    ],
  })
})
