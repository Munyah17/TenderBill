import { FileText } from 'lucide-react'
import Link from 'next/link'
import type { ComponentProps } from 'react'
import { Card } from '@/components/ui'

export const AUTH_SUBMIT_CLASS = 'w-full rounded-lg bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 disabled:opacity-60'

export function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-100 px-4 py-10">
      <Card className="w-full max-w-md overflow-hidden">
        <div className="flex items-center gap-3 bg-slate-900 px-6 py-5 text-white">
          <div className="grid size-10 place-items-center rounded-lg bg-brand-600">
            <FileText className="size-5" />
          </div>
          <p className="font-semibold">Tenderpreneur <span className="text-sm font-normal text-slate-300">— Zim eGP Portal</span></p>
        </div>
        <div className="space-y-5 p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {children}
        </div>
      </Card>
    </main>
  )
}

export function AuthField({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        required
        {...props}
      />
    </label>
  )
}

export function AuthSetupNotice() {
  return (
    <div className="space-y-4 text-sm text-slate-600">
      <p className="rounded-lg bg-brand-50 p-3 text-brand-900">
        Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code>, add your project credentials, and apply{' '}
        <code className="break-all">supabase/migrations/0001_rbac_foundation.sql</code> to enable accounts.
      </p>
      <Link href="/" className="font-semibold text-brand-700 hover:underline">Back to local mode</Link>
    </div>
  )
}
