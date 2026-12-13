import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { supabase, isDemo } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { NICK_RE } from '../lib/format'

function DemoNotice() {
  return isDemo ? (
    <div className="alert alert--warn">
      База данных ещё не подключена — регистрация заработает после настройки Supabase.
    </div>
  ) : null
}

export function Login() {
  const { session } = useAuth()
  const nav = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/profile" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) return setError('Неверная почта или пароль')
    nav('/profile')
  }

  return (
    <div className="container page auth">
      <form className="panel form auth__card" onSubmit={submit}>
        <h1 className="display auth__title">Вход</h1>
        <DemoNotice />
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
        <button className="btn btn--primary btn--block" disabled={busy || isDemo}>
          Войти
        </button>
        <p className="muted small center">
          Нет аккаунта? <Link to="/register">Регистрация</Link>
        </p>
      </form>
    </div>
  )
}

export function Register() {
  const { session } = useAuth()
  const nav = useNavigate()
  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/profile" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase) return
    setError('')
    if (!NICK_RE.test(nickname)) return setError('Ник: 3–16 символов, только латиница, цифры и _')
    if (password.length < 8) return setError('Пароль должен быть не короче 8 символов')

    setBusy(true)
    // проверяем, что ник свободен
    const { data: taken } = await supabase.rpc('nickname_taken', { nick: nickname })
    if (taken) {
      setBusy(false)
      return setError('Этот ник уже зарегистрирован')
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { nickname } },
    })
    setBusy(false)
    if (error) return setError(error.message)
    if (data.session) nav('/profile')
    else setInfo('Готово! Проверь почту и подтверди регистрацию, затем войди.')
  }

  return (
    <div className="container page auth">
      <form className="panel form auth__card" onSubmit={submit}>
        <h1 className="display auth__title">Регистрация</h1>
        <DemoNotice />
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
        <button className="btn btn--primary btn--block" disabled={busy || isDemo}>
          Создать аккаунт
        </button>
        <p className="muted small center">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      </form>
    </div>
  )
}
