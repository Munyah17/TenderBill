'use client'

import { createContext, use, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { EMPTY_AUTH, hasPermission, isPlatformPermission, isPro, type AuthState, type Permission } from '@/lib/permissions'
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client'

interface AuthContextValue extends AuthState {
  loading: boolean
  isPro: boolean
  refreshAuth: () => Promise<void>
  switchOrg: (orgId: string | null) => Promise<void>
  signOut: () => Promise<void>
  can: (perm: Permission) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function requestAuth(init?: RequestInit): Promise<AuthState> {
  const response = await fetch('/api/auth/me', { cache: 'no-store', ...init })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.error ?? 'Could not load your session')
  }
  return response.json()
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const [state, setState] = useState<AuthState>(() => ({ configured: isSupabaseConfigured(), auth: EMPTY_AUTH }))
  const [loading, setLoading] = useState(true)

  const refreshAuth = useCallback(async () => {
    try {
      setState(await requestAuth())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refreshAuth().catch(() => console.error('Could not load your session'))
  }, [refreshAuth])

  const switchOrg = useCallback(async (orgId: string | null) => {
    setState(await requestAuth({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orgId }),
    }))
    router.refresh()
  }, [router])

  const signOut = useCallback(async () => {
    await fetch('/api/auth/device-release', { method: 'POST' }).catch(() => {})
    const { error } = await createClient().auth.signOut()
    if (error) throw error
    try {
      await refreshAuth()
    } finally {
      window.location.replace('/login')
    }
  }, [refreshAuth])

  const value = useMemo<AuthContextValue>(() => ({
    ...state,
    loading,
    // Local mode has no billing — everything is unlocked.
    isPro: state.configured ? isPro(state.auth) : true,
    refreshAuth,
    switchOrg,
    signOut,
    can: (perm) => state.configured ? hasPermission(state.auth, perm) : !isPlatformPermission(perm),
  }), [state, loading, refreshAuth, switchOrg, signOut])

  return <AuthContext value={value}>{children}</AuthContext>
}

export function useAuth() {
  const value = use(AuthContext)
  if (!value) throw new Error('useAuth must be used within AuthProvider')
  return value
}
