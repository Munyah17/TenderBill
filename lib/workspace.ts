import { ORG_ROLE_LABELS, PLATFORM_ROLE_LABELS, type OrgRole, type Permission, type PlatformRole } from '@/lib/permissions'

export const ORG_ROLES = Object.keys(ORG_ROLE_LABELS) as OrgRole[]
export const PLATFORM_ROLES = Object.keys(PLATFORM_ROLE_LABELS) as PlatformRole[]
export const ADMIN_CONSOLE_PERMS: Permission[] = ['admin.users', 'admin.orgs', 'admin.sync', 'admin.audit', 'tenderdata.manage']

export const ORG_FIELDS = {
  name: 'Organisation name', reg_number: 'Registration number', tax_number: 'Tax number',
  praz_category: 'PRAZ category', address: 'Address', city: 'City', phone: 'Phone',
  email: 'Email', contact_person: 'Contact person',
} as const

export type Organisation = Record<keyof typeof ORG_FIELDS, string> & {
  id: string
  business_sectors: string[]
  is_active: boolean
  subscription_tier?: 'free' | 'pro'
}

export type ProfileSummary = { id: string; email: string; full_name: string; is_active: boolean }
export type Member = { user_id: string; role: OrgRole; profiles: ProfileSummary | null }
export type Invite = { id: string; org_id: string; email: string; role: OrgRole; organizations?: { id: string; name: string } | null }
export type RoleOverride = { org_id: string; role: OrgRole; permission: string; allowed: boolean }
export type OrgWorkspace = {
  activeOrg: Organisation | null
  members: Member[]
  invites: Invite[]
  myInvites: Invite[]
  overrides: RoleOverride[]
}

export const DOCUMENT_TYPES = {
  tax_clearance: 'ZIMRA ITF263', nssa: 'NSSA Certificate', praz: 'PRAZ Registration',
  licence: 'Licence', certificate: 'Certificate', other: 'Other',
} as const

export type DocumentType = keyof typeof DOCUMENT_TYPES
export type VaultDocument = {
  id: string
  user_id: string
  doc_type: DocumentType
  name: string
  reference: string
  issued_on: string | null
  expires_on: string | null
}

export const BID_STATUSES = ['draft', 'preparing', 'in_review', 'pending_approval', 'approved', 'submitted', 'awarded', 'unsuccessful', 'withdrawn'] as const
export type BidStatus = (typeof BID_STATUSES)[number]
export type WorkspaceBid = {
  id: string
  org_id: string | null
  created_by: string
  tender_id: string
  tender_title: string
  tender_entity: string
  tender_closing: string
  status: BidStatus
}

export type BidTask = { id: string; title: string; done: boolean; due_date: string | null }
export type BidComment = { id: string; body: string; created_at: string; profiles: Pick<ProfileSummary, 'full_name' | 'email'> | null }

export type AdminUser = ProfileSummary & { platform_role: PlatformRole | null; subscription_tier?: 'free' | 'pro'; created_at: string }
export type SyncRun = {
  id: number
  status: string
  started_at: string
  finished_at: string | null
  pages_total: number
  pages_done: number
  tenders_found: number
  error: string | null
}
export type AuditEntry = { id: number; action: string; entity: string; entity_id: string; meta: unknown; created_at: string }
export type AdminData = {
  users?: AdminUser[]
  organizations?: Organisation[]
  syncRuns?: SyncRun[]
  auditLogs?: AuditEntry[]
}
