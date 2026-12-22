export interface ManifestEntry {
  filename: string
  title: string
  description: string
  requiresFacts?: boolean
}

export const BID_PACKAGE_MANIFEST: ManifestEntry[] = [
  {
    filename: '00-Bid-Strategy-Brief.doc',
    title: 'Bid Strategy & Compliance Brief',
    description: 'INTERNAL — not for submission. The tender’s own terms, disqualification traps and scoring criteria distilled from the uploaded bidding document.',
    requiresFacts: true,
  },
  {
    filename: '01-Bid-Submission-Sheet.doc',
    title: 'Bid Submission Sheet',
    description: 'Standard PRAZ bid submission sheet — the prescribed first page of your bid. Sign, date and stamp it.',
  },
  {
    filename: '02-Tender-Summary.doc',
    title: 'Tender Summary',
    description: 'Reference sheet matching the generated documents to the eGP tender record.',
  },
  {
    filename: '03-Pricing-Schedule.doc',
    title: 'Pricing Schedule',
    description: 'Complete priced schedule with VAT handling and signature block.',
  },
  {
    filename: '04-Technical-Compliance.doc',
    title: 'Technical Compliance Statement',
    description: 'Editable response template for specifications and line-item compliance.',
  },
  {
    filename: '05-Delivery-Plan.doc',
    title: 'Delivery Plan',
    description: 'Editable delivery/mobilisation plan aligned to the tender deadline.',
  },
  {
    filename: '06-Bidder-Declaration.doc',
    title: 'Bidder Declaration',
    description: 'Validity, eligibility and no-conflict declaration. Sign, date and stamp it.',
  },
  {
    filename: '07-Compliance-Checklist.doc',
    title: 'Compliance Document Checklist',
    description: 'Submission checklist showing required and optional supporting documents.',
  },
  {
    filename: '08-Signatory-Authorisation.doc',
    title: 'Signatory Authorisation',
    description: 'Directors\' authorisation for the bid signatory — needed when the signer is not a director.',
  },
  {
    filename: '09-Beneficial-Ownership-Declaration.doc',
    title: 'Beneficial Ownership Declaration',
    description: 'Directors and ultimate beneficial owners disclosure required by the 2018 Procurement Regulations.',
  },
  {
    filename: '10-Litigation-History.doc',
    title: 'Litigation & Non-Performance History',
    description: 'Five-year litigation, dispute and contract non-performance statement.',
  },
  {
    filename: '11-Bid-Securing-Declaration.doc',
    title: 'Bid-Securing Declaration',
    description: 'Prescribed declaration used instead of a bid security/bond where the tender requires it.',
  },
]
