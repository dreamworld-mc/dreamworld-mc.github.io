import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { isDemo } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { NICK_RE } from '../lib/format'
import { OWNER_NICK } from '../lib/api'
import { ApplicationFields, draftProblems, emptyDraft, type ApplicationDraft } from '../components/ApplicationFields'
import dwLogo from '../assets/brand/dw.webp'

function useAfterLogin() {
  const location = useLocation()
  return (location.state as { from?: string } | null)?.from ?? '/app'
}

function AuthCard({ title, lead, wide, children }: { title: string; lead?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className="container page auth">
      <div className={`panel auth__card ${wide ? 'auth__card--wide' : ''}`}>
        <img className="auth__logo" src={dwLogo} alt="" width={94} height={60} />
        <h1 className="display auth__title">{title}</h1>
        {lead && <p className="auth__lead">{lead}</p>}
        {children}
      </div>
    </div>
  )
}

function DemoNote() {
  if (!isDemo) return null
  return (
    <div className="alert alert--warn">
      База данных ещё не подключена, поэтому сайт работает в демо-режиме: всё сохраняется только в этом браузере.
      Войди как <b>{OWNER_NICK}</b>, чтобы открыть админ-панель.
    </div>
  )
}

export function Login() {
  const { userId, signIn } = useAuth()
  const nav = useNavigate()
  const to = useAfterLogin()
  const [nickname, setNickname] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (userId) return <Navigate to={to} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await signIn(nickname.trim(), password)
      nav(to, { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard title="Вход" lead="Кабинет игрока открывается после одобрения заявки.">
      <form className="form" onSubmit={submit}>
        <DemoNote />
        <label className="field">
          <span>Ник в Minecraft</span>
          <input
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            required
            maxLength={16}
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Пароль</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required={!isDemo}
            autoComplete="current-password"
            placeholder={isDemo ? 'В демо-режиме можно оставить пустым' : undefined}
          />
        </label>
        {error && <div className="alert alert--error">{error}</div>}
        <button className="btn btn--primary btn--block" disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </button>
      </form>
      <p className="muted small center">
        Ещё не играешь у нас? <Link to="/register">Подай заявку</Link>
      </p>
    </AuthCard>
  )
}

// Черновик заявки сохраняется в браузере, чтобы ответы не пропали, если закрыть страницу
const DRAFT_KEY = 'dw-apply-draft'
function loadDraft(): { nickname: string; draft: ApplicationDraft } {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '{}')
    return {
      nickname: d.nickname ?? '',
      draft: { ...emptyDraft(), plans: d.plans ?? '', about: d.about ?? '', agree: Boolean(d.agree) },
    }
  } catch {
    return { nickname: '', draft: emptyDraft() }
  }
}

export function Register() {
  const { userId, signUp } = useAuth()
  const nav = useNavigate()
  const [initial] = useState(loadDraft)
  const [nickname, setNickname] = useState(initial.nickname)
  const [password, setPassword] = useState('')
  const [draft, setDraft] = useState(initial.draft)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const { plans, about, agree } = draft
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ nickname, plans, about, agree }))
  }, [nickname, draft])

  if (userId) return <Navigate to="/app" replace />

  const nick = nickname.trim()
  const missing = [
    ...(NICK_RE.test(nick) ? [] : ['ник']),
    ...(password.length >= 8 ? [] : ['пароль от 8 символов']),
    ...draftProblems(draft),
  ]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (missing.length) return
    setError('')
    setBusy(true)
    try {
      await signUp(nick, password, { plans: draft.plans.trim(), about: draft.about.trim(), files: draft.files })
      localStorage.removeItem(DRAFT_KEY)
      nav('/app', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthCard
      wide
      title="Заявка на сервер"
      lead="Будем рады, если ты коротко расскажешь о себе — чем увлекаешься, откуда узнал о сервере и почему хочешь присоединиться. Заявку рассмотрит администрация. Её статус и вопросы администрации ты увидишь, войдя на сайт по нику и паролю."
    >
      <form className="form" onSubmit={submit}>
        <DemoNote />
        <fieldset className="form__group">
          <legend>Аккаунт</legend>
          <div className="form__cols">
            <label className="field">
              <span>Ник в Minecraft</span>
              <input
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                required
                maxLength={16}
                autoComplete="username"
                autoCapitalize="off"
                spellCheck={false}
              />
              <small className={nick && !NICK_RE.test(nick) ? 'field__bad' : 'muted'}>
                {nick && !NICK_RE.test(nick)
                  ? 'От 3 до 16 символов: латиница, цифры и _'
                  : 'Точно как в игре — по нему тебя добавят на сервер'}
              </small>
            </label>
            <label className="field">
              <span>Пароль для сайта</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                autoComplete="new-password"
              />
              <small className="muted">Не короче 8 символов</small>
            </label>
          </div>
        </fieldset>

        <fieldset className="form__group">
          <legend>О тебе</legend>
          <ApplicationFields value={draft} onChange={setDraft} />
        </fieldset>

        {error && <div className="alert alert--error">{error}</div>}
        <button className="btn btn--primary btn--block" disabled={busy || missing.length > 0}>
          {busy ? 'Отправляем…' : 'Отправить заявку'}
        </button>
        {missing.length > 0 && <p className="form__missing">Осталось заполнить: {missing.join(', ')}</p>}
      </form>
      <p className="muted small center">
        Уже подавал заявку? <Link to="/login">Войти</Link>
      </p>
    </AuthCard>
  )
}
