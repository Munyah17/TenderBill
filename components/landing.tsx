import Link from 'next/link'
import {
  ArrowRight, BookOpen, Building2, FileCheck2, FileText, Gavel, Landmark,
  Megaphone, Radar, ShieldCheck, Store, Users,
} from 'lucide-react'

const FEATURES = [
  {
    icon: Radar,
    title: 'eGP Auto-Scanner',
    text: 'Every live tender on egp.praz.org.zw, refreshed automatically every 48 hours — never miss a closing date again.',
  },
  {
    icon: BookOpen,
    title: 'Plain-Language Guides',
    text: 'Jargon busters and step-by-step "how to apply" cards turn dense tender notices into clear instructions.',
  },
  {
    icon: FileCheck2,
    title: '4-Step Bid Pack Generator',
    text: 'Generate a ready-to-submit bid document from your company profile — cover letter, pricing, compliance and declarations.',
  },
  {
    icon: Megaphone,
    title: 'Direct Tender Listings',
    text: 'Vendors and procuring entities post opportunities directly, reviewed by PRAZ / eGP officers before going live.',
  },
  {
    icon: ShieldCheck,
    title: 'Compliance Vault',
    text: 'Keep ZIMRA ITF263, NSSA and PRAZ certificates in one place with expiry tracking, ready to attach to any bid.',
  },
  {
    icon: Users,
    title: 'Team RBAC',
    text: 'Owners, bid managers, finance, compliance and vendors — every teammate sees exactly what they should.',
  },
]

const AUDIENCES = [
  { icon: Store, title: 'Suppliers & SMEs', text: 'Find tenders in your sector and bid with confidence — no procurement background needed.' },
  { icon: Building2, title: 'Organisations', text: 'Coordinate your whole bid team, documents and approvals in one workspace.' },
  { icon: Landmark, title: 'PRAZ / eGP Officers', text: 'Review and publish direct listings with a clear audit trail for every decision.' },
  { icon: Gavel, title: 'Tender Vendors', text: 'Post your own procurement opportunities and reach verified Zimbabwean suppliers.' },
]

export function Landing() {
  return (
    <div className="min-h-full bg-white">
      {/* Hero */}
      <section className="bg-gradient-to-br from-brand-800 via-brand-700 to-emerald-600 text-white">
        <div className="max-w-6xl mx-auto px-8 py-20">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold mb-6">
            <Radar className="w-3.5 h-3.5" /> Live from egp.praz.org.zw
          </div>
          <h1 className="text-4xl md:text-5xl font-extrabold leading-tight max-w-3xl">
            Win more Zimbabwe public tenders
          </h1>
          <p className="mt-5 text-lg text-brand-50/90 max-w-2xl">
            Tender Bill scans the national eGP portal, explains every opportunity in plain
            language and generates ready-to-submit bid documents — so you spend time winning,
            not decoding paperwork.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register"
              className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-3 text-sm font-bold text-brand-800 shadow hover:bg-brand-50 transition-colors">
              Get started free <ArrowRight className="w-4 h-4" />
            </Link>
            <Link href="/login"
              className="inline-flex items-center gap-2 rounded-lg border border-white/40 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors">
              Sign in
            </Link>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-8 py-16">
        <h2 className="text-2xl font-bold text-slate-900">Everything you need to bid</h2>
        <p className="mt-1 text-sm text-slate-500">From discovery to submission, in one workspace.</p>
        <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border border-slate-200 p-5 hover:border-brand-300 hover:shadow-sm transition-all">
              <div className="w-10 h-10 rounded-lg bg-brand-50 flex items-center justify-center mb-3">
                <f.icon className="w-5 h-5 text-brand-700" />
              </div>
              <div className="font-semibold text-slate-800">{f.title}</div>
              <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Built for */}
      <section className="bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto px-8 py-16">
          <h2 className="text-2xl font-bold text-slate-900">Built for</h2>
          <div className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {AUDIENCES.map((a) => (
              <div key={a.title} className="rounded-xl bg-white border border-slate-200 p-5">
                <a.icon className="w-6 h-6 text-brand-600 mb-3" />
                <div className="font-semibold text-slate-800 text-sm">{a.title}</div>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">{a.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="max-w-6xl mx-auto px-8 py-16 text-center">
        <FileText className="w-8 h-8 text-brand-600 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-slate-900">Ready to win your next tender?</h2>
        <p className="mt-2 text-sm text-slate-500">Create a free account and start bidding today.</p>
        <Link href="/register"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-6 py-3 text-sm font-bold text-white hover:bg-brand-700 transition-colors">
          Create your account <ArrowRight className="w-4 h-4" />
        </Link>
      </section>
    </div>
  )
}
