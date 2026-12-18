'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { AUTH_SUBMIT_CLASS, AuthCard, AuthField, AuthSetupNotice } from '@/components/auth-card'
import { safeNextPath } from '@/lib/auth-redirect'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client'

export default function LoginPage() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setError('')
    setPending(true)
    try {
      const { error } = await createClient().auth.signInWithPassword({
        email: String(form.get('email')).trim(),
        password: String(form.get('password')),
      })
      if (error) throw error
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
      {!isSupabaseConfigured() ? <AuthSetupNotice /> : (
        <>
          {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          <form method="post" onSubmit={signIn} className="space-y-4">
            <AuthField label="Email" name="email" type="email" autoComplete="email" />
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
