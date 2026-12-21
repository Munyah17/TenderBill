import { ORG_ROLE_LABELS, PLATFORM_ROLE_LABELS, type OrgRole, type Permission, type PlatformRole, type SubscriptionTier } from '@/lib/permissions'

export const ORG_ROLES = Object.keys(ORG_ROLE_LABELS) as OrgRole[]
export const PLATFORM_ROLES = Object.keys(PLATFORM_ROLE_LABELS) as PlatformRole[]
export const ADMIN_CONSOLE_PERMS: Permission[] = ['admin.users', 'admin.orgs', 'admin.sync', 'admin.audit', 'admin.content', 'tenderdata.manage']

export const ORG_FIELDS = {
  name: 'Organisation name', reg_number: 'Registration number', tax_number: 'Tax number',
  praz_category: 'PRAZ category', address: 'Address', city: 'City', phone: 'Phone',
  email: 'Email', contact_person: 'Contact person',
} as const

export type Organisation = Record<keyof typeof ORG_FIELDS, string> & {
  id: string
  business_sectors: string[]
  is_active: boolean
  subscription_tier?: SubscriptionTier
  /** 'government' orgs are public entities — dedicated support & fee waivers */
  kind?: 'business' | 'government'
  employee_count?: number | null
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
  file_name: string | null
  file_size: number | null
  file_type: string | null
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

export const MANAGED_STATUSES = ['requested', 'quoted', 'accepted', 'declined', 'in_progress', 'submitted', 'awarded', 'unsuccessful', 'cancelled'] as const
export type ManagedStatus = (typeof MANAGED_STATUSES)[number]
export const MANAGED_STATUS_LABELS: Record<ManagedStatus, string> = {
  requested: 'Requested', quoted: 'Quote sent', accepted: 'Accepted', declined: 'Declined',
  in_progress: 'In progress', submitted: 'Submitted', awarded: 'Awarded',
  unsuccessful: 'Unsuccessful', cancelled: 'Cancelled',
}
export type ManagedRequest = {
  id: string
  org_id: string | null
  user_id: string
  tender_id: string
  tender_title: string
  tender_entity: string
  tender_closing: string
  message: string
  status: ManagedStatus
  success_fee_pct: number
  quote_notes: string
  handled_by: string | null
  assigned_consultant: string | null
  platform_fee_pct: number
  consultant_notes: string
  created_at: string
  updated_at: string
}

// Client-safe shape of a signed service-agreement record. Evidence fields
// (IP address, user agent, full terms snapshot) stay server-side.
export type ServiceAgreement = {
  id: string
  managed_request_id: string | null
  agreement_kind: 'master' | 'engagement'
  agreement_version: string
  terms_sha256: string
  signer_name: string
  signer_email: string
  signer_capacity: string
  accepted_at: string
}

export type ConsultantProfile = {
  user_id: string
  display_name: string
  specialisation: string
  rate_notes: string
  status: 'pending' | 'verified' | 'suspended'
  verified_by: string | null
  created_at: string
  updated_at: string
}

export type AdminUser = ProfileSummary & { platform_role: PlatformRole | null; subscription_tier?: SubscriptionTier; created_at: string }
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
export type HeroBanner = {
  id: string
  eyebrow: string
  title: string
  subtitle: string
  primary_label: string
  primary_href: string
  secondary_label: string
  secondary_href: string
  image_url: string | null
  image_alt: string
  is_active: boolean
  sort_order: number
  image_name?: string | null
  created_at?: string
  updated_at?: string
}
export type UserDevice = { user_id: string; device_key: string; user_agent: string | null; last_seen: string | null; created_at: string }
export type AdminData = {
  users?: AdminUser[]
  organizations?: Organisation[]
  syncRuns?: SyncRun[]
  auditLogs?: AuditEntry[]
  managedRequests?: ManagedRequest[]
  consultants?: ConsultantProfile[]
  userDevices?: UserDevice[]
}
