'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { AUTH_SUBMIT_CLASS, AuthCard, AuthField, AuthSetupNotice } from '@/components/auth-card'
import { safeNextPath } from '@/lib/auth-redirect'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client'

export default function RegisterPage() {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const next = safeNextPath(new URLSearchParams(window.location.search).get('next'))
    setError('')
    setPending(true)
    try {
      const { data, error } = await createClient().auth.signUp({
        email,
        password: String(form.get('password')),
        options: {
          data: {
            full_name: String(form.get('fullName')).trim(),
            username: String(form.get('username')).trim().toLowerCase(),
          },
          emailRedirectTo: `${window.location.origin}/api/auth/callback?next=${encodeURIComponent(next)}`,
        },
      })
      if (error) throw error
      if (data.session) {
        window.location.replace(next)
      } else {
        setConfirmationEmail(email)
      }
    } catch (error) {
      const code = (error as { code?: string })?.code ?? ''
      const message = error instanceof Error ? error.message : ''
      setError(
        code === 'over_request_rate_limit'
          ? 'Too many sign-up attempts from your network — please wait a minute or two and try again.'
          : /rate.?limit/i.test(message)
            ? 'Too many confirmation emails were sent recently — the mail service is temporarily at its limit. Please wait a few minutes and try again, or contact support if it persists.'
            : message || 'Could not create your account. Please try again.',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <AuthCard title={confirmationEmail ? 'Check your inbox' : 'Create an account'}>
      {!isSupabaseConfigured() ? <AuthSetupNotice /> : (
        <>
          {confirmationEmail ? (
            <p role="status" className="rounded-lg bg-brand-50 p-3 text-sm text-brand-900">
              We sent a confirmation link to <strong className="wrap-break-word">{confirmationEmail}</strong>. Open it in this browser to finish setting up your account.
            </p>
          ) : (
            <>
              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <form method="post" onSubmit={register} className="space-y-4">
                <AuthField label="Full name" name="fullName" autoComplete="name" />
                <AuthField label="Username" name="username" type="text" autoComplete="username" pattern="[a-z0-9_]{3,32}" title="3-32 lowercase letters, numbers or underscores" />
                <AuthField label="Email" name="email" type="email" autoComplete="email" />
                <AuthField label="Password" name="password" type="password" autoComplete="new-password" minLength={6} />
                <button type="submit" disabled={pending} className={AUTH_SUBMIT_CLASS}>
                  {pending ? 'Creating account…' : 'Create account'}
                </button>
              </form>
            </>
          )}
          <p className="text-sm text-slate-600">
            <Link href={`/login${typeof window !== 'undefined' ? window.location.search : ''}`} className="font-semibold text-brand-700 hover:underline">Back to sign in</Link>
          </p>
        </>
      )}
    </AuthCard>
  )
}
