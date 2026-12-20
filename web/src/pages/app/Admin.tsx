import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { SITE } from '../../config'
import { useAuth } from '../../lib/auth'
import { isDemo } from '../../lib/supabase'
import {
  askApplicant,
  getSettings,
  listMessages,
  listApplications,
  listPlayers,
  reviewApplication,
  setSetting,
  testWebhook,
  adminSetupTelegram,
  adminTelegramStatus,
  adminGetSetting,
  adminTelegramUnbindGroup,
  adminTelegramCheck,
  setRole,
  adminRename,
  banPlayer,
  unbanPlayer,
} from '../../lib/api'
import { NICK_RE, formatDate, headUrl } from '../../lib/format'
import type { Application, ApplicationMessage, ApplicationStatus, PlayerStatus, Profile, Role } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { Thread } from '../../components/Thread'
import { Attachments } from '../../components/Attachments'
import { AdminCities } from '../../components/profile/AdminCities'

type Tab = 'apps' | 'players' | 'cities' | 'settings'

const APP_STATUS: Record<ApplicationStatus, { label: string; cls: string }> = {
  pending: { label: 'Ждёт решения', cls: 'tag--gold' },
  question: { label: 'Вопрос задан', cls: 'tag--light' },
  approved: { label: 'Одобрена', cls: 'tag--green' },
  rejected: { label: 'Отклонена', cls: 'tag--red' },
}
const FILTER_LABEL: Record<ApplicationStatus, string> = {
  pending: 'Новые',
  question: 'Ждём ответа',
  approved: 'Одобренные',
  rejected: 'Отклонённые',
}
export function Admin() {
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => (params.get('tab') === 'cities' ? 'cities' : 'apps'))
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
          <button className={tab === 'cities' ? 'is-active' : ''} onClick={() => setTab('cities')}>
            Города
          </button>
          <button className={tab === 'settings' ? 'is-active' : ''} onClick={() => setTab('settings')}>
            Настройки
          </button>
        </div>
      </header>
      {error && <div className="alert alert--error">{error}</div>}
      {tab === 'apps' && <Applications apps={apps} reload={loadApps} />}
      {tab === 'players' && <Players me={profile.id} />}
      {tab === 'cities' && <AdminCities me={profile} />}
      {tab === 'settings' && (
        <div className="stack">
          <TelegramSettings />
          <Settings />
        </div>
      )}
    </div>
  )
}

// ---------------- Заявки ----------------

function Applications({ apps, reload }: { apps: Application[]; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<ApplicationStatus | 'all'>('pending')
  // ссылка из Telegram: /app/admin?app=<id> — сразу открываем нужную заявку
  const [params] = useSearchParams()
  const focus = params.get('app')
  const focused = apps.find((a) => a.id === focus)
  useEffect(() => {
    if (focused) setFilter(focused.status)
  }, [focused])
  const shown = filter === 'all' ? apps : apps.filter((a) => a.status === filter)
  const count = (s: ApplicationStatus) => apps.filter((a) => a.status === s).length

  return (
    <>
      <div className="feed-head">
        <div className="filters">
        {(['pending', 'question', 'approved', 'rejected'] as const).map((s) => (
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
            <ApplicationCard key={a.id} app={a} reload={reload} focus={a.id === focus} />
          ))}
        </div>
      )}
    </>
  )
}

function ApplicationCard({ app, reload, focus }: { app: Application; reload: () => Promise<void>; focus?: boolean }) {
  const ref = useRef<HTMLElement>(null)
  const nick = app.profile?.nickname ?? '?'
  const [messages, setMessages] = useState<ApplicationMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const open_ = app.status === 'pending' || app.status === 'question'
  const [open, setOpen] = useState(app.status === 'pending' || Boolean(focus))
  useEffect(() => {
    if (focus) {
      setOpen(true)
      ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [focus])

  const loadMessages = useCallback(async () => {
    setMessages(await listMessages(app.id))
  }, [app.id])
  useEffect(() => {
    loadMessages()
  }, [loadMessages, app.updated_at])

  // игрок ответил, а мы ещё не отреагировали
  const replied = app.status === 'pending' && messages.length > 0 && !messages[messages.length - 1].from_admin

  const act = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      setText('')
      await reload()
      await loadMessages()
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
    <article ref={ref} className={`panel appcard ${open_ ? '' : 'is-decided'}`}>
      <button className="appcard__head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <img src={headUrl(nick, 64)} alt="" width={40} height={40} />
        <span className="appcard__who">
          <b>{nick}</b>
          <small>{formatDate(app.updated_at)}</small>
        </span>
        {replied && <span className="tag tag--gold">Новый ответ</span>}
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
          {app.attachments.length > 0 && (
            <div className="appcard__q">
              <h4>Скриншоты и видео</h4>
              <Attachments urls={app.attachments} />
            </div>
          )}

          {messages.length > 0 && (
            <div className="appcard__q">
              <h4>Переписка</h4>
              <Thread messages={messages} viewer="admin" nickname={nick} />
            </div>
          )}

          {app.status === 'approved' ? (
            <>
              <div className="appcard__wl">
                <span className="muted small">Добавь игрока в белый список на сервере:</span>
                <button className="appcard__cmd" onClick={copy}>
                  <code>/{cmd}</code>
                  <span>{copied ? 'Скопировано' : 'Копировать'}</span>
                </button>
              </div>
              <p className="muted small appcard__note">Игрок принят. Роль и блокировка — во вкладке «Игроки».</p>
            </>
          ) : (
            <>
              {app.status === 'rejected' && (
                <p className="muted small appcard__note">
                  Заявка отклонена. Игрок может исправить её и отправить снова — тогда она появится в «Новых».
                </p>
              )}
              <label className="field">
                <span>Сообщение игроку</span>
                <textarea
                  rows={2}
                  maxLength={4000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={open_ ? 'Задай вопрос или уточни что-нибудь' : 'Можно приложить к решению'}
                />
                <small className="muted">
                  {open_
                    ? 'Игрок увидит сообщение у себя на сайте. При одобрении или отклонении текст уйдёт вместе с решением.'
                    : 'Текст уйдёт игроку вместе с решением.'}
                </small>
              </label>
              {error && <div className="alert alert--error">{error}</div>}
              <div className="form__row">
                {open_ && (
                  <button className="btn btn--small" disabled={busy || !text.trim()} onClick={() => act(() => askApplicant(app.id, text))}>
                    <Icon name="chat" size={14} /> Задать вопрос
                  </button>
                )}
                <button className="btn btn--primary btn--small" disabled={busy} onClick={() => act(() => reviewApplication(app.id, true, text))}>
                  ✓ {open_ ? 'Одобрить' : 'Всё-таки одобрить'}
                </button>
                {open_ && (
                  <button className="btn btn--danger btn--small" disabled={busy} onClick={() => act(() => reviewApplication(app.id, false, text))}>
                    ✕ Отклонить
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </article>
  )
}

// ---------------- Игроки ----------------

const ROLE_INFO: Record<Role, { label: string; cls: string; hint: string }> = {
  player: { label: 'Игрок', cls: 'tag--gray', hint: 'Обычный доступ к кабинету.' },
  moderator: { label: 'Модератор', cls: 'tag--light', hint: 'Может публиковать новости.' },
  admin: { label: 'Администратор', cls: 'tag--red', hint: 'Полный доступ, включая эту панель.' },
}

function Players({ me }: { me: string }) {
  const [players, setPlayers] = useState<Profile[]>([])
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'approved' | 'banned'>('approved')
  const [openId, setOpenId] = useState<string | null>(null)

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

  // Заявки на рассмотрении и отклонённые живут во вкладке «Заявки»
  const count = (s: PlayerStatus) => players.filter((p) => p.status === s).length
  const shown = players
    .filter((p) => p.status === filter)
    .filter((p) => p.nickname.toLowerCase().includes(q.trim().toLowerCase()))
    // сначала администрация
    .sort((a, b) => ['admin', 'moderator', 'player'].indexOf(a.role) - ['admin', 'moderator', 'player'].indexOf(b.role))

  return (
    <>
      <div className="players__bar">
        <div className="filters">
          <button className={`chip ${filter === 'approved' ? 'is-active' : ''}`} onClick={() => setFilter('approved')}>
            Игроки <span className="chip__count">{count('approved')}</span>
          </button>
          <button className={`chip ${filter === 'banned' ? 'is-active' : ''}`} onClick={() => setFilter('banned')}>
            Заблокированные <span className="chip__count">{count('banned')}</span>
          </button>
        </div>
        <div className="field players__search">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск по нику" />
        </div>
      </div>
      {error && <div className="alert alert--error">{error}</div>}
      {shown.length === 0 ? (
        <div className="empty">
          <Icon name="user" size={28} />
          <p>{q ? 'Никого не нашли' : filter === 'banned' ? 'Заблокированных нет' : 'Игроков пока нет'}</p>
        </div>
      ) : (
        <div className="players">
          {shown.map((p) => (
            <PlayerRow
              key={p.id}
              p={p}
              self={p.id === me}
              open={openId === p.id}
              onToggle={() => setOpenId(openId === p.id ? null : p.id)}
              reload={load}
            />
          ))}
        </div>
      )}
    </>
  )
}

function PlayerRow({ p, self, open, onToggle, reload }: {
  p: Profile
  self: boolean
  open: boolean
  onToggle: () => void
  reload: () => Promise<void>
}) {
  const [confirm, setConfirm] = useState<'admin' | 'ban' | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await fn()
      setConfirm(null)
      setReason('')
      await reload()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const pickRole = (r: Role) => {
    if (r === p.role) return
    if (r === 'admin') return setConfirm('admin')
    run(() => setRole(p.id, r))
  }

  const banned = p.status === 'banned'

  return (
    <div className={`player ${open ? 'is-open' : ''}`}>
      <button className="player__head" onClick={onToggle} aria-expanded={open}>
        <img src={headUrl(p.nickname, 64)} alt="" width={36} height={36} />
        <span className="player__who">
          <b>{p.nickname}</b>
          <small className="muted">
            {self ? 'Это ты · ' : ''}
            {p.minecraft_uuid ? 'привязан к игре' : 'не привязан к игре'}
          </small>
        </span>
        {banned ? (
          <span className="tag tag--red">Заблокирован</span>
        ) : (
          <span className={`tag ${ROLE_INFO[p.role].cls}`}>{ROLE_INFO[p.role].label}</span>
        )}
        <span className={`appcard__chev ${open ? 'is-open' : ''}`}>›</span>
      </button>

      {open && (
        <div className="player__body">
          <dl className="player__facts">
            <div>
              <dt>На сайте с</dt>
              <dd>{formatDate(p.created_at)}</dd>
            </div>
            <div>
              <dt>Привязка к игре</dt>
              <dd>{p.linked_at ? formatDate(p.linked_at) : 'нет'}</dd>
            </div>
          </dl>
          <Link className="btn btn--small player__open" to={`/u/${encodeURIComponent(p.nickname)}`}>
            Открыть профиль
          </Link>

          {self ? (
            <p className="muted small">Свою роль и статус изменить нельзя — чтобы случайно не потерять доступ.</p>
          ) : banned ? (
            <>
              {p.ban_reason && (
                <div className="review-comment">
                  <span className="muted small">Причина блокировки</span>
                  <p>{p.ban_reason}</p>
                </div>
              )}
              <div className="form__row">
                <button className="btn btn--small" disabled={busy} onClick={() => run(() => unbanPlayer(p.id))}>
                  Разблокировать
                </button>
              </div>
            </>
          ) : (
            <>
              <RenameSection p={p} reload={reload} />
              <div className="player__section">
                <h4>Роль</h4>
                <div className="seg seg--small">
                  {(['player', 'moderator', 'admin'] as const).map((r) => (
                    <button key={r} className={p.role === r ? 'is-active' : ''} disabled={busy} onClick={() => pickRole(r)}>
                      {ROLE_INFO[r].label}
                    </button>
                  ))}
                </div>
                <small className="muted">{ROLE_INFO[p.role].hint}</small>
                {confirm === 'admin' && (
                  <div className="confirm">
                    <p>
                      Выдать <b>{p.nickname}</b> полный доступ, включая админ-панель?
                    </p>
                    <div className="form__row">
                      <button className="btn btn--primary btn--small" disabled={busy} onClick={() => run(() => setRole(p.id, 'admin'))}>
                        Да, выдать
                      </button>
                      <button className="btn btn--small" onClick={() => setConfirm(null)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="player__section">
                <h4>Блокировка</h4>
                {confirm === 'ban' ? (
                  <div className="confirm confirm--red">
                    <label className="field">
                      <span>Причина — её увидит игрок</span>
                      <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Причина блокировки — увидит игрок" />
                    </label>
                    <div className="form__row">
                      <button className="btn btn--danger btn--small" disabled={busy} onClick={() => run(() => banPlayer(p.id, reason))}>
                        Заблокировать {p.nickname}
                      </button>
                      <button className="btn btn--small" onClick={() => setConfirm(null)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <small className="muted">Закроет доступ к кабинету. Роль сбросится до «Игрока».</small>
                    <div className="form__row">
                      <button className="btn btn--danger btn--small" onClick={() => setConfirm('ban')}>
                        Заблокировать
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
          {error && <div className="alert alert--error">{error}</div>}
        </div>
      )}
    </div>
  )
}

function RenameSection({ p, reload }: { p: Profile; reload: () => Promise<void> }) {
  const [nick, setNick] = useState(p.nickname)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const valid = NICK_RE.test(nick.trim()) && nick.trim() !== p.nickname
  return (
    <div className="player__section">
      <h4>Ник</h4>
      <div className="form__row player__rename">
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={16} spellCheck={false} />
        <button
          className="btn btn--small"
          disabled={busy || !valid}
          onClick={async () => {
            setBusy(true)
            setError('')
            try {
              await adminRename(p.id, nick.trim())
              await reload()
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          Переименовать
        </button>
      </div>
      <small className="muted">Не забудь поменять ник и в белом списке сервера.</small>
      {error && <div className="alert alert--error">{error}</div>}
    </div>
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

// ---------------- Telegram-бот ----------------

function TelegramSettings() {
  const [connected, setConnected] = useState(false)
  const [token, setToken] = useState('')
  const [welcome, setWelcome] = useState('')
  const [savedWelcome, setSavedWelcome] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [group, setGroup] = useState<string | null>(null)
  const [sitePublic, setSitePublic] = useState(false)
  const [channel, setChannel] = useState('')
  const [savedChannel, setSavedChannel] = useState('')

  const load = useCallback(async () => {
    try {
      const st = await getSettings()
      setConnected(Boolean(st.telegram_token))
      setGroup((await adminTelegramStatus()).group ?? null)
      const w = await adminGetSetting('telegram_welcome')
      setWelcome(w)
      setSavedWelcome(w)
      setSitePublic((await adminGetSetting('site_public')) === '1')
      const c = await adminGetSetting('telegram_channel')
      setChannel(c)
      setSavedChannel(c)
    } catch {
      /* старые версии базы без этих функций */
    }
  }, [])
  useEffect(() => {
    load()
  }, [load])

  const toggleSite = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await setSetting('site_public', sitePublic ? '' : '1')
      setSitePublic(!sitePublic)
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const saveChannel = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const c = channel.trim().replace(/^https?:\/\/t\.me\//, '').replace(/^@/, '')
      await setSetting('telegram_channel', c)
      setChannel(c)
      setSavedChannel(c)
      setMsg({ ok: true, text: 'Канал сохранён' })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const connect = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await adminSetupTelegram(token)
      setToken('')
      // Telegram отвечает через пару секунд
      let res = await adminTelegramStatus()
      for (let i = 0; i < 8 && res.state === 'waiting'; i++) {
        await new Promise((r) => setTimeout(r, 1000))
        res = await adminTelegramStatus()
      }
      if (res.state === 'ok') setMsg({ ok: true, text: 'Бот подключён! Напиши ему /start, чтобы проверить.' })
      else if (res.state === 'waiting') setMsg({ ok: true, text: 'Токен сохранён. Telegram ещё не ответил — проверь бота через минуту.' })
      else setMsg({ ok: false, text: 'Telegram не принял подключение: ' + (res.detail ?? 'неизвестная ошибка') })
      await load()
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const unbind = async () => {
    setBusy(true)
    try {
      await adminTelegramUnbindGroup()
      setGroup(null)
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  const [report, setReport] = useState<{ ok: boolean; text: string }[] | null>(null)
  const check = async () => {
    setBusy(true)
    setReport(null)
    try {
      const r = await adminTelegramCheck()
      const lines: { ok: boolean; text: string }[] = []
      const info = r.info
      if (r.state === 'waiting') lines.push({ ok: false, text: 'Telegram не ответил за 10 секунд. Попробуй ещё раз.' })
      else if (r.error || !info) lines.push({ ok: false, text: 'Telegram не принял токен. Возьми новый в @BotFather и нажми «Переподключить».' })
      else {
        if (!info.url) lines.push({ ok: false, text: 'У бота не задан адрес для сообщений. Вставь токен и нажми «Переподключить».' })
        else if (!info.url.includes('/functions/v1/telegram-bot'))
          lines.push({ ok: false, text: 'Бот всё ещё подключён к другому сервису (например, Livegram). Отключи его там, затем нажми «Переподключить».' })
        else lines.push({ ok: true, text: 'Бот подключён к сайту' })
        const err = info.last_error_message
        const recent = info.last_error_date && Date.now() / 1000 - info.last_error_date < 3600
        if (err && recent) {
          const hint = /401/.test(err)
            ? 'В Supabase у функции telegram-bot выключи «Verify JWT» (Edge Functions → telegram-bot → Details).'
            : /404/.test(err)
              ? 'Функция telegram-bot не найдена: проверь, что она создана и называется именно так.'
              : /500|502|503/.test(err)
                ? 'Функция падает с ошибкой: выполни 0004_telegram.sql заново и заново вставь код функции.'
                : ''
          lines.push({ ok: false, text: `Последняя ошибка: «${err}». ${hint}` })
        } else if (info.url) lines.push({ ok: true, text: 'Сообщения доходят без ошибок' })
        if (info.pending_update_count > 0)
          lines.push({ ok: false, text: `Сообщений ждут доставки: ${info.pending_update_count}` })
      }
      lines.push(
        r.admin_linked
          ? { ok: true, text: 'Твой Telegram подключён в профиле' }
          : { ok: false, text: 'Твой Telegram не подключён: Профиль → Уведомления → Подключить. Без этого /bind не сработает.' },
      )
      setReport(lines)
    } catch (e) {
      setReport([{ ok: false, text: (e as Error).message }])
    } finally {
      setBusy(false)
    }
  }

  const saveWelcome = async () => {
    setBusy(true)
    setMsg(null)
    try {
      await setSetting('telegram_welcome', welcome)
      setSavedWelcome(welcome)
      setMsg({ ok: true, text: 'Приветствие сохранено' })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel settings">
      <div className="settings__head">
        <Icon name="telegram" size={22} className="tg-color" />
        <div>
          <h2>Telegram-бот @{SITE.telegramBot}</h2>
          <p className="muted small">
            Уведомления игрокам о заявке и связь с администрацией, как в Livegram.{' '}
            {connected ? <b className="ok-text">Подключён</b> : <b className="warn-text">Не подключён</b>}
          </p>
        </div>
      </div>
      <ol className="settings__how muted small">
        <li>
          В @BotFather: <code>/mybots</code> → бот → «API Token». Скопируй токен.
        </li>
        <li>Вставь его сюда и нажми «Подключить». Токен хранится в закрытой части базы.</li>
        <li>Включи уведомления у себя в профиле — без этого бот не узнает, что ты админ.</li>
        <li>
          Добавь бота в группу администрации и отправь там <code>/bind</code>. Заявки и сообщения боту будут
          приходить в группу, а ответить на них (reply) сможет любой участник.
        </li>
      </ol>
      {connected && (
        <div className="settings__group">
          <Icon name="chat" size={18} />
          {group ? (
            <>
              <span>
                Группа: <b>{group}</b>
              </span>
              <button className="btn btn--small" disabled={busy} onClick={unbind}>
                Отвязать
              </button>
            </>
          ) : (
            <span className="muted">Группа не подключена — уведомления приходят админам в личку.</span>
          )}
        </div>
      )}
      <div className="form__row">
        <label className="field settings__input">
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={connected ? 'Новый токен — только если меняешь бота' : '123456789:AA…'}
            autoComplete="off"
          />
        </label>
        <button className="btn btn--primary" disabled={busy || token.trim().length < 30} onClick={connect}>
          {connected ? 'Переподключить' : 'Подключить'}
        </button>
      </div>
      {connected && (
        <div className="settings__channel">
          <h3>Канал новостей → лента сайта</h3>
          <p className="muted small">
            Добавь бота администратором в канал — новые посты сами появятся в ленте вместе с фото и видео, правки тоже
            подтянутся. Видео больше 20 МБ Telegram боту не отдаёт: у таких постов будет ссылка на канал.
          </p>
          <div className="form__row">
            <label className="field settings__input">
              <input
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="DreamWorldNews"
                autoComplete="off"
              />
            </label>
            <button className="btn btn--small" disabled={busy || channel === savedChannel} onClick={saveChannel}>
              Сохранить канал
            </button>
          </div>
          <p className="muted small">
            Если бот был подключён до появления ленты, нажми{' '}
            <button className="linkbtn" disabled={busy} onClick={connect}>
              обновить подключение
            </button>{' '}
            — без этого Telegram не будет присылать ему посты канала. Токен вводить не нужно.
          </p>
        </div>
      )}
      {connected && (
        <div className={`surprise ${sitePublic ? 'is-on' : ''}`}>
          <div>
            <b>{sitePublic ? 'Сайт открыт для игроков' : 'Сайт пока секрет'}</b>
            <p className="muted small">
              {sitePublic
                ? 'Бот показывает приветствие ниже и кнопки «Подать заявку», «Сайт», «Конституция».'
                : 'Бот не упоминает сайт: короткое приветствие и кнопки только на Discord и канал. В канал и чужие группы бот никогда ничего не пишет.'}
            </p>
          </div>
          <button className={`btn btn--small ${sitePublic ? '' : 'btn--primary'}`} disabled={busy} onClick={toggleSite}>
            {sitePublic ? 'Снова скрыть' : 'Открыть сайт'}
          </button>
        </div>
      )}
      <label className="field">
        <span>Приветствие по /start{sitePublic ? '' : ' — когда сайт откроется'}</span>
        <textarea
          rows={6}
          maxLength={3500}
          value={welcome}
          onChange={(e) => setWelcome(e.target.value)}
          placeholder="Пусто — стандартное приветствие: о сервере, заявка на сайте, уведомления и связь с администрацией"
        />
        <small className="muted">Под приветствием бот сам добавит кнопки: заявка, сайт, Конституция, Discord и канал.</small>
      </label>
      <div className="form__row">
        <button className="btn btn--small" disabled={busy || welcome === savedWelcome} onClick={saveWelcome}>
          Сохранить приветствие
        </button>
        {connected && (
          <button className="btn btn--small" disabled={busy} onClick={check}>
            Проверить бота
          </button>
        )}
      </div>
      {report && (
        <ul className="check-list">
          {report.map((l) => (
            <li key={l.text} className={l.ok ? 'is-ok' : 'is-bad'}>
              {l.text}
            </li>
          ))}
        </ul>
      )}
      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}
    </section>
  )
}
