// Client-safe integration constants & types. Server-side logic lives in
// lib/integrations.ts (service-role + webhook secrets — never import that
// file from client components).

export const INTEGRATION_KINDS = ['slack', 'teams', 'discord', 'webhook'] as const
export type IntegrationKind = (typeof INTEGRATION_KINDS)[number]

export const INTEGRATION_LABELS: Record<IntegrationKind, string> = {
  slack: 'Slack',
  teams: 'Microsoft Teams',
  discord: 'Discord',
  webhook: 'Custom webhook',
}

export type OrgIntegrationRow = {
  id: string
  org_id: string
  kind: IntegrationKind
  name: string
  webhook_url: string
  relay_messages: boolean
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}
