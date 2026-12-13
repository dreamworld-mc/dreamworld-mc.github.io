import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { supabase, isDemo } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { NICK_RE } from '../lib/format'
import dwLogo from '../assets/brand/dw.webp'

function useAfterLogin() {
  const location = useLocation()
  return (location.state as { from?: string } | null)?.from ?? '/app'
}

function AuthCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="container page auth">
      <div className="panel auth__card">
        <img className="auth__logo" src={dwLogo} alt="" width={94} height={60} />
        <h1 className="display auth__title">{title}</h1>
        {children}
      </div>
    </div>
  )
}

// В демо-режиме вход по одному нику, чтобы посмотреть кабинет
function DemoLogin() {
  const { demoSignIn } = useAuth()
  const nav = useNavigate()
  const to = useAfterLogin()
  const [nick, setNick] = useState('Steve')
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!NICK_RE.test(nick)) return setError('Ник: 3–16 символов, только латиница, цифры и _')
    demoSignIn(nick)
    nav(to, { replace: true })
  }
  return (
    <form className="form" onSubmit={submit}>
      <div className="alert alert--warn">
        База данных ещё не подключена. Можно войти в демо-режиме, чтобы посмотреть кабинет.
      </div>
      <label className="field">
        <span>Ник в Minecraft</span>
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={16} />
      </label>
      {error && <div className="alert alert--error">{error}</div>}
      <button className="btn btn--primary btn--block">Войти в демо</button>
    </form>
  )
}

export function Login() {
  const { userId } = useAuth()
  const nav = useNavigate()
  const to = useAfterLogin()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (userId) return <Navigate to={to} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return setError('Неверная почта или пароль')
    nav(to, { replace: true })
  }

  return (
    <AuthCard title="Вход">
      {isDemo ? (
        <DemoLogin />
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>Почта</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Пароль</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>
          {error && <div className="alert alert--error">{error}</div>}
          <button className="btn btn--primary btn--block" disabled={busy}>
            Войти
          </button>
        </form>
      )}
      <p className="muted small center">
        Нет аккаунта? <Link to="/register">Регистрация</Link>
      </p>
    </AuthCard>
  )
}

export function Register() {
  const { userId } = useAuth()
  const nav = useNavigate()
  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  if (userId) return <Navigate to="/app" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setError('')
    if (!NICK_RE.test(nickname)) return setError('Ник: 3–16 символов, только латиница, цифры и _')
    if (password.length < 8) return setError('Пароль должен быть не короче 8 символов')

    setBusy(true)
    const { data: taken } = await supabase.rpc('nickname_taken', { nick: nickname })
    if (taken) {
      setBusy(false)
      return setError('Этот ник уже зарегистрирован')
    }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { nickname } } })
    setBusy(false)
    if (error) return setError(error.message)
    if (data.session) nav('/app')
    else setInfo('Готово! Проверь почту и подтверди регистрацию, затем войди.')
  }

  return (
    <AuthCard title="Регистрация">
      {isDemo ? (
        <DemoLogin />
      ) : (
        <form className="form" onSubmit={submit}>
          <label className="field">
            <span>Ник в Minecraft</span>
            <input value={nickname} onChange={(e) => setNickname(e.target.value)} required maxLength={16} />
            <small className="muted">Именно тот, под которым играешь на сервере</small>
          </label>
          <label className="field">
            <span>Почта</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Пароль</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
            />
          </label>
          {error && <div className="alert alert--error">{error}</div>}
          {info && <div className="alert alert--ok">{info}</div>}
          <button className="btn btn--primary btn--block" disabled={busy}>
            Создать аккаунт
          </button>
        </form>
      )}
      <p className="muted small center">
        Уже есть аккаунт? <Link to="/login">Войти</Link>
      </p>
    </AuthCard>
  )
}
