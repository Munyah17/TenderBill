import 'server-only'

import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/admin'
import { PRICING } from '@/lib/pricing'
import { ApiError } from '@/lib/workspace-api'

// Bump this whenever the wording changes — the version is recorded on every
// signature and the full text is stored verbatim with it.
export const MANAGED_AGREEMENT_VERSION = 'platinum-engagement-1.0'
export const MANAGED_AGREEMENT_DATE = '20 December 2025'

export type ManagedRequestRow = {
  id: string
  tender_id: string
  tender_title: string
  tender_entity: string
  tender_closing: string
  success_fee_pct: number
  quote_notes: string
  org_id: string | null
  user_id: string
  status: string
}

export type ServiceAgreementRow = {
  id: string
  managed_request_id: string | null
  org_id: string | null
  user_id: string
  agreement_kind: 'master' | 'engagement'
  agreement_version: string
  terms_snapshot: string
  terms_sha256: string
  signer_name: string
  signer_email: string
  signer_capacity: string
  confirm_read: boolean
  confirm_fee: boolean
  confirm_authority: boolean
  ip_address: string
  user_agent: string
  accepted_at: string
}

// The client-visible shape — evidence fields that only matter in a dispute
// (IP, user agent, full snapshot) stay server-side.
export function publicAgreement(row: ServiceAgreementRow) {
  return {
    id: row.id,
    managed_request_id: row.managed_request_id,
    agreement_kind: row.agreement_kind,
    agreement_version: row.agreement_version,
    terms_sha256: row.terms_sha256,
    signer_name: row.signer_name,
    signer_email: row.signer_email,
    signer_capacity: row.signer_capacity,
    accepted_at: row.accepted_at,
  }
}

export function adminDb(): SupabaseClient {
  const client = createAdminClient()
  if (!client) throw new ApiError(503, 'The agreement service is not configured')
  return client
}

export function termsHash(terms: string): string {
  return createHash('sha256').update(terms, 'utf8').digest('hex')
}

// Server-side evidence of where and how the acceptance happened.
export function clientEvidence(request: Request): { ip: string; userAgent: string } {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const ip = (forwarded || request.headers.get('x-real-ip') || '').slice(0, 64)
  const userAgent = (request.headers.get('user-agent') || '').slice(0, 500)
  return { ip, userAgent }
}

export function masterTermsText(): string {
  return `MANAGED SERVICES AND SUCCESS FEE AGREEMENT
Version ${MANAGED_AGREEMENT_VERSION} — ${MANAGED_AGREEMENT_DATE}

This Managed Services and Success Fee Agreement (the "Agreement") is a legally
binding contract between:

  (1) Tenderpreneur, the operator of the Tenderpreneur procurement platform
      ("the Provider", "we", "us"); and

  (2) the client identified in the Signature and Acceptance Record
      ("the Client", "you").

By typing your full legal name, ticking the acceptance confirmations and
selecting "I Agree and Sign", you execute this Agreement electronically and it
takes effect on the Acceptance Date in the Signature Record.

1. SERVICES

  1.1 The Provider assigns verified accountants, economists and/or bid
      consultants to prepare and submit bids on the Client's behalf for the
      tender described in each Engagement Schedule.

  1.2 Each Engagement Schedule covers one tender and is formed only when the
      Provider issues a written engagement/quote on the platform and the
      Client signs this Agreement for that engagement through the platform's
      electronic acceptance flow.

  1.3 Unless agreed otherwise in writing, the subscription covers up to four
      (4) full tender preparations and submissions per calendar month. Unused
      allocations do not roll over.

  1.4 The Provider will exercise reasonable skill and care. The Provider does
      not warrant that any bid will be accepted, shortlisted or awarded.

2. SUBSCRIPTION FEE AND APPLICATION COSTS

  2.1 The Client pays the Platinum subscription fee (currently US$${PRICING.platinum.monthly} per
      month, or the rate agreed in writing).

  2.2 The Client funds all application costs and disbursements, including bid
      security/bid bonds, PRAZ and SPOC fees, tender document fees, printing,
      courier and materials required to apply.

3. SUCCESS FEE

  3.1 For every contract awarded to the Client — or to an affiliate, related
      entity, nominee or successor of the Client — on a tender handled under
      an Engagement Schedule, the Client shall pay the Provider a success fee
      equal to the Success Fee Percentage in that Schedule (default 3%) of the
      Total Awarded Contract Value.

  3.2 "Total Awarded Contract Value" means the full contract price stated in
      the award notice, award letter or signed contract, including priced
      options subsequently exercised, exclusive of VAT unless the award
      documents state otherwise.

  3.3 The success fee is payable whether the award results directly from the
      submitted bid, a negotiated or shortlisted outcome, or a re-issue or
      re-run of substantially the same tender within the Tail Period.

  3.4 Notification: the Client shall notify the Provider in writing within
      five (5) business days of becoming aware of an award, and shall provide
      the award notice/letter or contract (commercially sensitive content may
      be limited to the Total Awarded Contract Value) within ten (10) business
      days of request.

  3.5 Payment: the success fee is invoiced on award and payable within
      fourteen (14) days of invoice or within seven (7) days of the Client's
      first receipt of payment under the awarded contract, whichever is
      earlier.

  3.6 Tail Period: the success fee remains payable for any award made within
      twelve (12) months of the bid submission date, even after this
      Agreement or the subscription ends.

  3.7 Late payment attracts interest at 2% per month or part thereof, plus
      all reasonable collection costs including legal fees on the attorney-
      and-client scale.

  3.8 No set-off or deduction may be made against the success fee except as
      agreed in writing.

  3.9 Non-circumvention: the Client shall not circumvent the success fee by
      routing the awarded work through another legal entity, trade name,
      nominee or related party. Awards so routed are deemed awards to the
      Client.

4. CLIENT OBLIGATIONS

  4.1 The Client warrants that all information and documents supplied are
      true, complete and accurate, and that it is eligible to bid.

  4.2 The Client warrants that the individual signing has full authority to
      bind the Client and, for organisations, holds the stated capacity.

  4.3 The Client shall cooperate promptly — approvals, certificates, bid
      security and signatures — before submission deadlines.

  4.4 Where the platform allows review, the Client remains responsible for
      reviewing the bid before submission.

5. ELECTRONIC SIGNATURE AND RECORDS

  5.1 Under the Electronic Transactions and Electronic Commerce Act
      [Chapter 12:09] of Zimbabwe, the Parties agree this Agreement may be
      concluded and signed by data message.

  5.2 The Client's typed full name, the ticked confirmations and the
      "I Agree and Sign" action together constitute the Client's electronic
      signature, with the same force as a handwritten signature.

  5.3 The Provider records as evidence of acceptance: the exact terms text
      displayed, its SHA-256 digest, the typed signature and capacity, the
      account email, the server timestamp, the IP address and the browser
      user agent. The Parties agree these records are admissible and presumed
      accurate unless rebutted.

  5.4 Agreement records are immutable. A change of terms creates a new
      versioned record; history is never edited.

6. CONFIDENTIALITY

  Each Party keeps the other's commercial and personal information
  confidential and uses it only for the services, except as required by law.

7. LIABILITY

  7.1 The Provider is not liable for indirect or consequential loss, lost
      profits, or the loss of an award.
  7.2 The Provider's aggregate liability is limited to the subscription fees
      paid by the Client in the six (6) months preceding the claim.
  7.3 Nothing limits liability that cannot lawfully be limited.

8. INDEMNITY

  The Client indemnifies the Provider against losses and claims arising from
  false or misleading documents or information supplied by the Client, the
  Client's ineligibility to bid, or the Client's breach of this Agreement.

9. TERM AND TERMINATION

  This Agreement binds the Client for each accepted Engagement Schedule.
  Cancelling the subscription or the platform account does not cancel accrued
  rights or the Tail Period obligation in clause 3.6.

10. DISPUTES

  10.1 The Parties first attempt good-faith resolution for fourteen (14)
       days.
  10.2 Failing resolution, the dispute is referred to arbitration under the
       Arbitration Act [Chapter 7:15] of Zimbabwe, seat Harare, one
       arbitrator, in English. The award is final and binding.

11. GENERAL

  This Agreement is governed by the laws of Zimbabwe. Together with its
  Engagement Schedule it is the entire agreement for that engagement. If a
  provision is unenforceable the rest continues. No delay or indulgence is a
  waiver. The Client may not assign this Agreement without the Provider's
  written consent. Notices may be given by platform message or email.

SIGNATURE AND ACCEPTANCE RECORD

  The following is recorded electronically at the moment of acceptance:
  signer name, account email, signatory capacity, consent confirmations,
  acceptance timestamp, IP address, browser user agent, agreement version
  and the SHA-256 digest of this document.`
}

// The per-tender schedule that converts the master terms into a specific,
// provable obligation for one managed request.
export function engagementTermsText(row: ManagedRequestRow): string {
  const schedule = `

ENGAGEMENT SCHEDULE A — MANAGED BID ENGAGEMENT

  Managed request reference : ${row.id}
  Tender reference          : ${row.tender_id}
  Tender                    : ${row.tender_title || 'As listed'}
  Procuring entity          : ${row.tender_entity || 'As listed'}
  Advertised closing date   : ${row.tender_closing || 'As listed'}
  Success Fee Percentage    : ${row.success_fee_pct}% of the Total Awarded Contract Value
  Provider engagement notes : ${row.quote_notes?.trim() || 'None recorded'}

The Client's signature below applies the Agreement to this specific
engagement and creates the payment obligation in clause 3 on award.`
  return masterTermsText() + schedule
}

export async function engagementAgreementFor(requestId: string): Promise<ServiceAgreementRow | null> {
  const { data, error } = await adminDb()
    .from('service_agreements')
    .select('*')
    .eq('managed_request_id', requestId)
    .eq('agreement_kind', 'engagement')
    .order('accepted_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new ApiError(502, 'Could not read the agreement record')
  return (data as ServiceAgreementRow | null) ?? null
}

export async function recordEngagementAgreement(params: {
  request: Request
  managedRequest: ManagedRequestRow
  orgId: string | null
  userId: string
  email: string
  signerName: string
  signerCapacity: string
}): Promise<ServiceAgreementRow> {
  const terms = engagementTermsText(params.managedRequest)
  const { ip, userAgent } = clientEvidence(params.request)
  const { data, error } = await adminDb()
    .from('service_agreements')
    .insert({
      managed_request_id: params.managedRequest.id,
      org_id: params.orgId,
      user_id: params.userId,
      agreement_kind: 'engagement',
      agreement_version: MANAGED_AGREEMENT_VERSION,
      terms_snapshot: terms,
      terms_sha256: termsHash(terms),
      signer_name: params.signerName,
      signer_email: params.email,
      signer_capacity: params.signerCapacity,
      confirm_read: true,
      confirm_fee: true,
      confirm_authority: true,
      ip_address: ip,
      user_agent: userAgent,
    })
    .select('*')
    .single()
  if (error || !data) throw new ApiError(502, 'Could not record the signed agreement')
  return data as ServiceAgreementRow
}
