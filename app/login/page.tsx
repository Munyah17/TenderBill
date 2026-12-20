'use client'

import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { AUTH_SUBMIT_CLASS, AuthCard, AuthField, AuthSetupNotice } from '@/components/auth-card'
import { safeNextPath } from '@/lib/auth-redirect'
import { isSupabaseConfigured } from '@/lib/supabase/client'

export default function LoginPage() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError('')
    setPending(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: String(form.get('identifier')).trim(),
          password: String(form.get('password')),
        }),
      })
      const body = await response.json().catch(() => null)
      if (!response.ok) throw new Error(body?.error ?? 'Could not sign in. Please try again.')
      const next = new URLSearchParams(window.location.search).get('next')
      window.location.replace(safeNextPath(next))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not sign in. Please try again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthCard title="Sign in">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-brand-700">
        <ArrowLeft className="size-4" /> Back to Home
      </Link>
      {!isSupabaseConfigured() ? <AuthSetupNotice /> : (
        <>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <form method="post" onSubmit={signIn} className="space-y-4">
            <AuthField label="Email or username" name="identifier" type="text" autoComplete="username" />
            <AuthField label="Password" name="password" type="password" autoComplete="current-password" />
            <button type="submit" disabled={pending} className={AUTH_SUBMIT_CLASS}>
              {pending ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="text-sm text-slate-600">
            New to Tender Bill?{' '}
            <Link href="/register" className="font-semibold text-brand-700 hover:underline">Create an account</Link>
          </p>
        </>
      )}
    </AuthCard>
  )
}
