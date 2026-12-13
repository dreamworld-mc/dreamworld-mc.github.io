import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react'
import { supabase, isDemo } from './supabase'
import { demo, loginEmail, nickToEmail, nicknameTaken, submitApplication, type ApplicationInput } from './api'
import type { Profile } from './types'

interface AuthState {
  /** id пользователя, если вошёл */
  userId: string | null
  profile: Profile | null
  loading: boolean
  refreshProfile: () => Promise<void>
  signIn: (nickname: string, password: string) => Promise<void>
  /** Регистрация = подача заявки */
  signUp: (nickname: string, password: string, application: ApplicationInput) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)
const DEMO_KEY = 'dw-demo-user'

function readDemoSession() {
  if (!isDemo) return null
  const id = localStorage.getItem(DEMO_KEY)
  return id ? demo.getProfile(id) : null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(readDemoSession)
  const [userId, setUserId] = useState<string | null>(() => profile?.id ?? null)
  const [loading, setLoading] = useState(!isDemo)

  const loadProfile = useCallback(async (id: string | undefined) => {
    if (isDemo) {
      setProfile(id ? demo.getProfile(id) : null)
      return
    }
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

  const demoEnter = (p: Profile) => {
    localStorage.setItem(DEMO_KEY, p.id)
    setUserId(p.id)
    setProfile(p)
  }

  const value: AuthState = {
    userId,
    profile,
    loading,
    refreshProfile: () => loadProfile(userId ?? undefined),

    signIn: async (nickname, password) => {
      if (isDemo) {
        const p = demo.findProfile(nickname)
        if (!p) throw new Error('Игрок с таким ником не найден. Сначала подай заявку.')
        return demoEnter(p)
      }
      const email = (await loginEmail(nickname)) ?? nickToEmail(nickname)
      const { error } = await supabase!.auth.signInWithPassword({ email, password })
      if (error) throw new Error('Неверный ник или пароль')
    },

    signUp: async (nickname, password, application) => {
      if (await nicknameTaken(nickname)) throw new Error('Этот ник уже зарегистрирован. Если это ты — просто войди.')
      if (isDemo) {
        const p = demo.createProfile(nickname)
        await submitApplication(p.id, application)
        return demoEnter(demo.getProfile(p.id)!)
      }
      const { data, error } = await supabase!.auth.signUp({
        email: nickToEmail(nickname),
        password,
        options: { data: { nickname } },
      })
      if (error) {
        if (/already registered|already exists/i.test(error.message)) throw new Error('Этот ник уже зарегистрирован. Если это ты — просто войди.')
        if (/rate limit/i.test(error.message)) throw new Error('Слишком много попыток. Подожди немного и попробуй снова.')
        throw new Error('Не удалось зарегистрироваться: ' + error.message)
      }
      if (!data.session || !data.user) {
        throw new Error('Регистрация требует подтверждения почты. Отключи его в настройках Supabase (см. README).')
      }
      await submitApplication(data.user.id, application)
      await loadProfile(data.user.id)
    },

    signOut: async () => {
      if (isDemo) {
        localStorage.removeItem(DEMO_KEY)
        setUserId(null)
        setProfile(null)
        return
      }
      await supabase?.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
