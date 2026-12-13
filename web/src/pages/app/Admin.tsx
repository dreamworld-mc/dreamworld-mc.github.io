import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../lib/auth'
import { isDemo } from '../../lib/supabase'
import {
  getSettings,
  listApplications,
  listPlayers,
  reviewApplication,
  setSetting,
  testWebhook,
  updatePlayer,
} from '../../lib/api'
import { formatDate, headUrl } from '../../lib/format'
import type { Application, ApplicationStatus, PlayerStatus, Profile, Role } from '../../lib/types'
import { Icon } from '../../components/Icon'

type Tab = 'apps' | 'players' | 'settings'

const APP_STATUS: Record<ApplicationStatus, { label: string; cls: string }> = {
  pending: { label: 'Ожидает', cls: 'tag--gold' },
  approved: { label: 'Одобрена', cls: 'tag--green' },
  rejected: { label: 'Отклонена', cls: 'tag--red' },
}
const FILTER_LABEL: Record<ApplicationStatus, string> = {
  pending: 'Ожидают',
  approved: 'Одобренные',
  rejected: 'Отклонённые',
}
const PLAYER_STATUS: Record<PlayerStatus, { label: string; cls: string }> = {
  pending: { label: 'Заявка', cls: 'tag--gold' },
  approved: { label: 'Игрок', cls: 'tag--green' },
  rejected: { label: 'Отклонён', cls: 'tag--gray' },
  banned: { label: 'Заблокирован', cls: 'tag--red' },
}
const ROLES: { value: Role; label: string }[] = [
  { value: 'player', label: 'Игрок' },
  { value: 'moderator', label: 'Модератор' },
  { value: 'admin', label: 'Администратор' },
]

export function Admin() {
  const { profile } = useAuth()
  const [tab, setTab] = useState<Tab>('apps')
  const [apps, setApps] = useState<Application[]>([])
  const [error, setError] = useState('')

  const loadApps = useCallback(async () => {
    try {
      setApps(await listApplications())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    loadApps()
  }, [loadApps])

  if (profile?.role !== 'admin') return <Navigate to="/app" replace />
  const pending = apps.filter((a) => a.status === 'pending').length

  return (
    <div className="app-page admin">
      <header className="admin__head">
        <h1 className="display">Админ-панель</h1>
        <div className="seg">
          <button className={tab === 'apps' ? 'is-active' : ''} onClick={() => setTab('apps')}>
            Заявки {pending > 0 && <b className="seg__badge">{pending}</b>}
          </button>
          <button className={tab === 'players' ? 'is-active' : ''} onClick={() => setTab('players')}>
            Игроки
          </button>
          <button className={tab === 'settings' ? 'is-active' : ''} onClick={() => setTab('settings')}>
            Настройки
          </button>
        </div>
      </header>
      {error && <div className="alert alert--error">{error}</div>}
      {tab === 'apps' && <Applications apps={apps} reload={loadApps} />}
      {tab === 'players' && <Players me={profile.id} />}
      {tab === 'settings' && <Settings />}
    </div>
  )
}

// ---------------- Заявки ----------------

function Applications({ apps, reload }: { apps: Application[]; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<ApplicationStatus | 'all'>('pending')
  const shown = filter === 'all' ? apps : apps.filter((a) => a.status === filter)
  const count = (s: ApplicationStatus) => apps.filter((a) => a.status === s).length

  return (
    <>
      <div className="feed-head">
        <div className="filters">
        {(['pending', 'approved', 'rejected'] as const).map((s) => (
          <button key={s} className={`chip ${filter === s ? 'is-active' : ''}`} onClick={() => setFilter(s)}>
            {FILTER_LABEL[s]}
            <span className="chip__count">{count(s)}</span>
          </button>
        ))}
        <button className={`chip ${filter === 'all' ? 'is-active' : ''}`} onClick={() => setFilter('all')}>
          Все <span className="chip__count">{apps.length}</span>
        </button>
        </div>
      </div>
      {shown.length === 0 ? (
        <div className="empty">
          <Icon name="mail" size={28} />
          <p>{filter === 'pending' ? 'Новых заявок нет' : 'Здесь пока пусто'}</p>
        </div>
      ) : (
        <div className="stack">
          {shown.map((a) => (
            <ApplicationCard key={a.id} app={a} reload={reload} />
          ))}
        </div>
      )}
    </>
  )
}

function ApplicationCard({ app, reload }: { app: Application; reload: () => Promise<void> }) {
  const nick = app.profile?.nickname ?? '?'
  const [comment, setComment] = useState(app.review_comment ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const decided = app.status !== 'pending'
  const [open, setOpen] = useState(!decided)

  const decide = async (approve: boolean) => {
    setBusy(true)
    setError('')
    try {
      await reviewApplication(app.id, approve, comment)
      await reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const cmd = `whitelist add ${nick}`
  const copy = () => {
    navigator.clipboard?.writeText(cmd)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <article className={`panel appcard ${decided ? 'is-decided' : ''}`}>
      <button className="appcard__head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <img src={headUrl(nick, 64)} alt="" width={40} height={40} />
        <span className="appcard__who">
          <b>{nick}</b>
          <small>{formatDate(app.updated_at)}</small>
        </span>
        <span className={`tag ${APP_STATUS[app.status].cls}`}>{APP_STATUS[app.status].label}</span>
        <span className={`appcard__chev ${open ? 'is-open' : ''}`}>›</span>
      </button>

      {open && (
        <div className="appcard__body">
          <div className="appcard__q">
            <h4>Откуда узнал и планы</h4>
            <p>{app.plans}</p>
          </div>
          <div className="appcard__q">
            <h4>О себе</h4>
            <p>{app.about}</p>
          </div>
          {app.screenshots.length > 0 && (
            <div className="app-summary__shots">
              {app.screenshots.map((s) => (
                <a key={s} href={s} target="_blank" rel="noreferrer">
                  <img src={s} alt="" loading="lazy" />
                </a>
              ))}
            </div>
          )}

          {app.status === 'approved' && (
            <div className="appcard__wl">
              <span className="muted small">Добавь игрока в белый список на сервере:</span>
              <button className="appcard__cmd" onClick={copy}>
                <code>/{cmd}</code>
                <span>{copied ? 'Скопировано' : 'Копировать'}</span>
              </button>
            </div>
          )}

          <label className="field">
            <span>Комментарий для игрока {decided ? '' : '— по желанию'}</span>
            <textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Например, что стоит дописать в заявке"
            />
          </label>
          {error && <div className="alert alert--error">{error}</div>}
          <div className="form__row">
            {app.status !== 'approved' && (
              <button className="btn btn--primary btn--small" disabled={busy} onClick={() => decide(true)}>
                ✓ Одобрить
              </button>
            )}
            {app.status !== 'rejected' && (
              <button className="btn btn--danger btn--small" disabled={busy} onClick={() => decide(false)}>
                ✕ Отклонить
              </button>
            )}
          </div>
        </div>
      )}
    </article>
  )
}

// ---------------- Игроки ----------------

function Players({ me }: { me: string }) {
  const [players, setPlayers] = useState<Profile[]>([])
  const [error, setError] = useState('')
  const [q, setQ] = useState('')

  const load = useCallback(async () => {
    try {
      setPlayers(await listPlayers())
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const update = async (id: string, patch: { role?: Role; status?: PlayerStatus }) => {
    setError('')
    try {
      await updatePlayer(id, patch)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const shown = players.filter((p) => p.nickname.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <>
      <div className="field admin__search">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по нику" />
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      <div className="players">
        {shown.map((p) => {
          const self = p.id === me
          return (
            <div key={p.id} className="player">
              <img src={headUrl(p.nickname, 64)} alt="" width={36} height={36} />
              <div className="player__who">
                <b>
                  {p.nickname} {self && <span className="muted small">(ты)</span>}
                </b>
                <span className="player__meta">
                  <span className={`tag ${PLAYER_STATUS[p.status].cls}`}>{PLAYER_STATUS[p.status].label}</span>
                  <span className="muted small">{p.minecraft_uuid ? 'привязан к игре' : 'не привязан'}</span>
                </span>
              </div>
              <div className="player__actions">
                <select
                  value={p.role}
                  disabled={self}
                  onChange={(e) => update(p.id, { role: e.target.value as Role })}
                  aria-label="Роль"
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                {!self &&
                  (p.status === 'banned' ? (
                    <button className="btn btn--small" onClick={() => update(p.id, { status: 'approved' })}>
                      Разблокировать
                    </button>
                  ) : (
                    <button className="btn btn--small btn--danger" onClick={() => update(p.id, { status: 'banned' })}>
                      Заблокировать
                    </button>
                  ))}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

// ---------------- Настройки ----------------

function Settings() {
  const [set, setSet] = useState<Record<string, boolean>>({})
  const [hook, setHook] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setSet(await getSettings())
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg({ ok: true, text: ok })
      await load()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const valid = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//.test(hook.trim())

  return (
    <section className="panel settings">
      <div className="settings__head">
        <Icon name="discord" size={22} />
        <div>
          <h2>Уведомления о заявках в Discord</h2>
          <p className="muted small">
            Каждая новая заявка будет приходить сообщением в выбранный канал.{' '}
            {set.discord_webhook ? (
              <b className="ok-text">Подключено</b>
            ) : (
              <b className="warn-text">Не настроено</b>
            )}
          </p>
        </div>
      </div>
      <ol className="settings__how muted small">
        <li>В Discord открой настройки канала → «Интеграции» → «Вебхуки».</li>
        <li>Нажми «Новый вебхук», выбери канал и скопируй URL.</li>
        <li>Вставь его сюда и сохрани. Ссылка хранится в закрытой части базы и не видна игрокам.</li>
      </ol>
      <div className="form__row">
        <label className="field settings__input">
          <input
            value={hook}
            onChange={(e) => setHook(e.target.value)}
            placeholder="https://discord.com/api/webhooks/…"
            autoComplete="off"
          />
        </label>
        <button className="btn btn--primary" disabled={busy || !valid} onClick={() => run(() => setSetting('discord_webhook', hook), 'Сохранено')}>
          Сохранить
        </button>
      </div>
      <div className="form__row">
        <button className="btn btn--small" disabled={busy || !set.discord_webhook} onClick={() => run(testWebhook, 'Тестовое сообщение отправлено — проверь канал')}>
          Отправить тест
        </button>
        {set.discord_webhook && (
          <button className="btn btn--small" disabled={busy} onClick={() => run(() => setSetting('discord_webhook', ''), 'Уведомления отключены')}>
            Отключить
          </button>
        )}
      </div>
      {isDemo && <p className="muted small">В демо-режиме сообщения в Discord не отправляются.</p>}
      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}
    </section>
  )
}
