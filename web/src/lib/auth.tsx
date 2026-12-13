import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react'
import { supabase, isDemo } from './supabase'
import type { Profile } from './types'

interface AuthState {
  /** id пользователя, если вошёл */
  userId: string | null
  profile: Profile | null
  loading: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
  /** Только в демо-режиме: войти под тестовым игроком */
  demoSignIn: (nickname: string) => void
}

const AuthContext = createContext<AuthState | null>(null)
const DEMO_KEY = 'dw-demo-user'

function demoProfile(nickname: string): Profile {
  return {
    id: 'demo',
    nickname,
    role: 'admin',
    minecraft_uuid: null,
    linked_at: null,
    created_at: new Date().toISOString(),
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [userId, setUserId] = useState<string | null>(() => (isDemo && localStorage.getItem(DEMO_KEY) ? 'demo' : null))
  const [profile, setProfile] = useState<Profile | null>(() => {
    const nick = isDemo ? localStorage.getItem(DEMO_KEY) : null
    return nick ? demoProfile(nick) : null
  })
  const [loading, setLoading] = useState(!isDemo)

  const loadProfile = useCallback(async (id: string | undefined) => {
    if (!supabase || !id) {
      setProfile(null)
      return
    }
    const { data } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle()
    setProfile((data as Profile) ?? null)
  }, [])

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(async ({ data }) => {
      setUserId(data.session?.user.id ?? null)
      await loadProfile(data.session?.user.id)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setUserId(s?.user.id ?? null)
      // не ждём внутри колбэка — рекомендация Supabase
      setTimeout(() => loadProfile(s?.user.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const value: AuthState = {
    userId,
    profile,
    loading,
    refreshProfile: () => loadProfile(userId ?? undefined),
    signOut: async () => {
      if (isDemo) {
        localStorage.removeItem(DEMO_KEY)
        setUserId(null)
        setProfile(null)
        return
      }
      await supabase?.auth.signOut()
    },
    demoSignIn: (nickname) => {
      localStorage.setItem(DEMO_KEY, nickname)
      setUserId('demo')
      setProfile(demoProfile(nickname))
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
