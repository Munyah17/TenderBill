// Priority category engine. Each sector has a strong `any` pattern (matched
// against title + supplier category names/codes) and a `titleOnly` pattern for
// noisier terms that must appear in the tender title itself.

export interface PriorityCategory {
  id: string
  label: string
  icon: string
  blurb: string
  any: RegExp
  titleOnly?: RegExp
}

export const PRIORITY_CATEGORIES: PriorityCategory[] = [
  {
    id: 'software',
    label: 'Software & ICT Systems',
    icon: 'Code2',
    blurb: 'Software dev, licensing, MIS, portals, databases, ERP',
    any: /\b(software|application|erp|mis\b|database|web ?portal|website|e-?learning|licen[cs]e|antivirus|ict\b|information technology|billing system|payroll system|accounting system|management information|cyber ?security|computer system|sap\b|microsoft|office 365|firewall|server\b)/i,
    titleOnly: /\b(digital|automation|cloud|e-government|app\b|system development|backup solution|hosting|domain)/i,
  },
  {
    id: 'computers',
    label: 'Computers & Gadgets',
    icon: 'Laptop',
    blurb: 'Laptops, desktops, printers, tablets, projectors, UPS',
    any: /\b(computer|laptop|desktop|printer|scanner|photocopier|photocopy|tablet|projector|workstation|monitor|ict equipment|ict hardware|office equipment|toner|cartridge|multifunction|hard ?drive|ssd\b|all-in-one|shredder|laminator)/i,
    titleOnly: /\b(gadget|ups\b|uninterruptible)/i,
  },
  {
    id: 'cctv',
    label: 'CCTV, Cameras & Security',
    icon: 'Cctv',
    blurb: 'Surveillance, cameras, access control, alarms, biometrics',
    any: /\b(cctv|surveillance|camera|access control|biometric|intrusion|x-?ray scanner|metal detector|video surveillance|drones?\b|security system|security equipment|alarm)/i,
    titleOnly: /\b(boom ?gate|electric fence|body cam|dash ?cam)/i,
  },
  {
    id: 'gps',
    label: 'GPS & Vehicle Tracking',
    icon: 'Satellite',
    blurb: 'GPS trackers, fleet management, telematics',
    any: /\b(gps|tracking system|tracker|telematics|fleet management|vehicle tracking|fuel monitoring)/i,
  },
  {
    id: 'solar',
    label: 'Solar & Energy Systems',
    icon: 'Sun',
    blurb: 'Solar PV, inverters, batteries, solar water pumping',
    any: /\b(solar|photovoltaic|pv\b|inverter|renewable|mini ?grid)/i,
    titleOnly: /\b(battery|batteries|lithium|generator|genset|backup power|power back-?up|ups\b|uninterruptible|battery bank)/i,
  },
  {
    id: 'networking',
    label: 'Networking & Comms',
    icon: 'Network',
    blurb: 'LAN/Wi-Fi, cabling, fibre, PABX, radios, telecoms',
    any: /\b(network|networking|lan\b|wan\b|wi-?fi|router|cabling|fibre|fiber optic|pabx|telecommunication|telecom|voip|broadband|structured cabling|two-?way radio)/i,
    titleOnly: /\b(switch|internet|communication|intercom|mast|antenna|radio|telephone)/i,
  },
  {
    id: 'maintenance',
    label: 'Maintenance & Support',
    icon: 'Wrench',
    blurb: 'Repairs, servicing, SLAs, ICT & equipment maintenance',
    any: /\b(maintenance|repair|servicing|service level agreement|annual maintenance|amc\b|overhaul|refurbish|calibration)/i,
    titleOnly: /\b(support services|technical support|air ?condition|hvac|generator service|equipment maintenance|rehabilitation)/i,
  },
]

const OTHER_PATTERNS: { id: string; label: string; keywords: RegExp }[] = [
  { id: 'works', label: 'Construction & Works', keywords: /\b(construction|civil works|building|road|drilling|borehole|renovation|housing|infrastructure|plumbing|electrical installation|fencing|guard house|works\b)/i },
  { id: 'vehicles', label: 'Vehicles & Plant', keywords: /\b(vehicle|truck|tractor|motorcycle|bus\b|ambulance|plant|machinery|earthmoving|excavator|grader|fuel\b|lubricant|tyre|tire)/i },
  { id: 'medical', label: 'Medical & Pharma', keywords: /\b(medical|medicine|pharmaceutical|hospital|laboratory|lab equipment|clinical|dental|surgical|diagnostic|vaccine|reagent)/i },
  { id: 'food', label: 'Food & Provisions', keywords: /\b(food|groceries|catering|rations|meal|grain|maize|rice|cooking oil|provisions|canteen)/i },
  { id: 'stationery', label: 'Stationery & Office', keywords: /\b(stationery|office supplies|furniture|printing|branded|uniform|clothing|ppe\b|protective|textile)/i },
  { id: 'consultancy', label: 'Consultancy & Studies', keywords: /\b(consult|feasibility|study|survey|assessment|audit|evaluation|training|capacity building|research|expression of interest|eoi\b)/i },
  { id: 'agric', label: 'Agriculture & Inputs', keywords: /\b(agric|fertilizer|fertiliser|seed|pesticide|irrigation|livestock|poultry|farm|crop|dipping|animal)/i },
  { id: 'utilities', label: 'Utilities & Services', keywords: /\b(water|sewer|electricity|waste|refuse|cleaning|security services|insurance|transport|travel|air ticket|courier|banking|valuation|estate)/i },
]

export const OTHER_LABELS: Record<string, string> = Object.fromEntries(
  OTHER_PATTERNS.map((c) => [c.id, c.label]),
)

export function classifyTender(t: {
  title: string
  categoryCodes: string[]
  categoryNames: string[]
}): { priority: string[]; other: string[] } {
  const all = `${t.title} ${t.categoryNames.join(' ')} ${t.categoryCodes.join(' ')}`
  const title = t.title
  const priority = PRIORITY_CATEGORIES
    .filter((c) => c.any.test(all) || (c.titleOnly ? c.titleOnly.test(title) : false))
    .map((c) => c.id)
  const other = OTHER_PATTERNS.filter((c) => c.keywords.test(all)).map((c) => c.id)
  return { priority, other }
}
