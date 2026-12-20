// RBAC permission engine. Platform roles and org roles map to permission keys;
// orgs can override per-role grants in org_role_permissions.

export const PERMISSIONS = [
  // tender discovery
  'tenders.view', 'tenders.save', 'tenders.follow', 'tenders.compare',
  'tenders.list',
  'searches.save',
  // bids
  'bids.view', 'bids.create', 'bids.edit', 'bids.assign', 'bids.submit',
  'bids.approve', 'bids.delete',
  // pricing
  'pricing.manage',
  // documents / compliance
  'docs.view', 'docs.upload', 'compliance.manage',
  // team / org
  'team.view', 'team.invite', 'team.manage', 'org.profile.edit', 'org.billing',
  // analytics
  'analytics.view', 'recommend.view',
  // platform admin
  'admin.users', 'admin.orgs', 'admin.sync', 'admin.roles', 'admin.audit', 'admin.support', 'admin.content',
  'tenderdata.manage', 'procure.manage',
] as const

export type Permission = (typeof PERMISSIONS)[number]

export type PlatformRole = 'super_admin' | 'platform_admin' | 'tender_data_manager' | 'support_officer' | 'egp_officer'
export type OrgRole =
  | 'owner' | 'admin' | 'bid_manager' | 'bid_preparation' | 'finance' | 'compliance' | 'executive' | 'viewer' | 'vendor'

export const PLATFORM_ROLE_LABELS: Record<PlatformRole, string> = {
  super_admin: 'Super Administrator',
  platform_admin: 'Platform Administrator',
  tender_data_manager: 'Tender Data Manager',
  support_officer: 'Customer Support Officer',
  egp_officer: 'PRAZ / eGP Officer',
}

export const ORG_ROLE_LABELS: Record<OrgRole, string> = {
  owner: 'Business Owner',
  admin: 'Organisation Admin',
  bid_manager: 'Bid Manager',
  bid_preparation: 'Bid Preparation Officer',
  finance: 'Finance Officer',
  compliance: 'Compliance Officer',
  executive: 'Executive Viewer',
  viewer: 'Organisation Viewer',
  vendor: 'Tender Vendor',
}

const ALL_TENDER_PERMS: Permission[] = [
  'tenders.view', 'tenders.save', 'tenders.follow', 'tenders.compare', 'searches.save',
]

// Every signed-in user gets these regardless of role
const BASE_PERMS: Permission[] = [...ALL_TENDER_PERMS, 'bids.view', 'bids.create', 'bids.edit', 'docs.view', 'docs.upload', 'pricing.manage', 'analytics.view']

export const PLATFORM_MATRIX: Record<PlatformRole, Permission[]> = {
  super_admin: [...PERMISSIONS],
  platform_admin: [
    ...ALL_TENDER_PERMS,
    'admin.users', 'admin.orgs', 'admin.sync', 'admin.support', 'admin.audit', 'admin.content', 'analytics.view',
    'tenderdata.manage', 'docs.view', 'bids.view',
  ],
  tender_data_manager: [
    ...ALL_TENDER_PERMS, 'admin.sync', 'tenderdata.manage', 'analytics.view', 'bids.view', 'docs.view',
  ],
  support_officer: [
    ...ALL_TENDER_PERMS, 'admin.support', 'docs.view', 'bids.view',
  ],
  egp_officer: [
    ...ALL_TENDER_PERMS, 'procure.manage', 'recommend.view', 'analytics.view',
    'bids.view', 'docs.view', 'searches.save',
  ],
}

export const ORG_MATRIX: Record<OrgRole, Permission[]> = {
  owner: [...PERMISSIONS.filter((p) => !p.startsWith('admin.') && p !== 'tenderdata.manage')],
  admin: [
    ...ALL_TENDER_PERMS,
    'bids.view', 'bids.create', 'bids.edit', 'bids.assign', 'bids.submit', 'bids.approve', 'bids.delete',
    'pricing.manage', 'docs.view', 'docs.upload', 'compliance.manage',
    'team.view', 'team.invite', 'team.manage', 'org.profile.edit', 'org.billing', 'analytics.view',
  ],
  bid_manager: [
    ...ALL_TENDER_PERMS,
    'bids.view', 'bids.create', 'bids.edit', 'bids.assign', 'bids.submit',
    'docs.view', 'docs.upload', 'team.view', 'team.invite', 'analytics.view',
  ],
  bid_preparation: [
    ...ALL_TENDER_PERMS, 'bids.view', 'bids.create', 'bids.edit', 'docs.view', 'docs.upload', 'team.view',
  ],
  finance: [
    ...ALL_TENDER_PERMS, 'bids.view', 'bids.edit', 'pricing.manage', 'docs.view', 'docs.upload', 'team.view', 'analytics.view',
  ],
  compliance: [
    ...ALL_TENDER_PERMS, 'bids.view', 'compliance.manage', 'docs.view', 'docs.upload', 'team.view', 'analytics.view',
  ],
  executive: [
    ...ALL_TENDER_PERMS, 'bids.view', 'bids.approve', 'docs.view', 'team.view', 'analytics.view',
  ],
  viewer: [...ALL_TENDER_PERMS, 'bids.view', 'docs.view', 'team.view'],
  vendor: [
    ...ALL_TENDER_PERMS,
    'tenders.list', 'bids.view', 'bids.create', 'bids.edit', 'docs.view', 'docs.upload',
    'team.view', 'team.invite', 'team.manage', 'org.profile.edit', 'analytics.view', 'recommend.view',
  ],
}

// Platinum ($50/mo) covers up to this many full tender preparations &
// submissions per calendar month per workspace — the "1 per week" notion.
// Requests that were declined or cancelled do not count toward the cap.
export const MANAGED_MONTHLY_CAP = 4

export type SubscriptionTier = 'free' | 'pro' | 'managed'
export const SUBSCRIPTION_TIERS: SubscriptionTier[] = ['free', 'pro', 'managed']
export const TIER_LABELS: Record<SubscriptionTier, string> = {
  free: 'Free',
  pro: 'Pro',
  managed: 'Platinum (Managed)',
}

export type ConsultantStatus = 'pending' | 'verified' | 'suspended'

export interface AuthContext {
  user: { id: string; email: string; fullName: string } | null
  platformRole: PlatformRole | null
  accountType: 'individual' | 'business'
  plan: SubscriptionTier
  activeOrgId: string | null
  orgRole: OrgRole | null
  orgPlan: SubscriptionTier | null
  /** 'government' when the active org is a public entity */
  orgKind: 'business' | 'government' | null
  memberships: { orgId: string; orgName: string; role: OrgRole; plan: SubscriptionTier; kind?: 'business' | 'government' }[]
  orgOverrides: Record<string, boolean> // `${role}:${permission}` -> allowed
  consultantStatus: ConsultantStatus | null
}

export interface AuthState {
  configured: boolean
  auth: AuthContext
}

export const EMPTY_AUTH: AuthContext = {
  user: null,
  platformRole: null,
  accountType: 'individual',
  plan: 'free',
  activeOrgId: null,
  orgRole: null,
  orgPlan: null,
  orgKind: null,
  memberships: [],
  orgOverrides: {},
  consultantStatus: null,
}

export function isPlatformPermission(perm: Permission): boolean {
  return perm.startsWith('admin.') || perm === 'tenderdata.manage' || perm === 'procure.manage'
}

export function hasPermission(ctx: AuthContext | null, perm: Permission): boolean {
  if (!ctx?.user) return false
  if (ctx.platformRole) {
    if (PLATFORM_MATRIX[ctx.platformRole].includes(perm)) return true
    // platform roles keep base user abilities too
    if (BASE_PERMS.includes(perm)) return true
  }
  if (isPlatformPermission(perm)) return false
  if (ctx.orgRole) {
    const key = `${ctx.orgRole}:${perm}`
    const override = ctx.orgOverrides[key]
    if (override !== undefined) return override
    return ORG_MATRIX[ctx.orgRole].includes(perm)
  }
  return BASE_PERMS.includes(perm)
}

export function navAllowed(ctx: AuthContext | null, perm: Permission): boolean {
  return hasPermission(ctx, perm)
}

// Pro-level features (bid doc generator) unlock for paid users, members of paid
// organisations (pro or managed), and platform staff for support/testing.
export function isPro(ctx: AuthContext | null): boolean {
  if (!ctx?.user) return false
  if (ctx.platformRole) return true
  return ctx.plan !== 'free' || (ctx.orgPlan !== null && ctx.orgPlan !== 'free')
}
