import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../../config'
import { useAuth } from '../../lib/auth'
import { getMyApplication, listMessages, markApplicationSeen, replyApplication, submitApplication } from '../../lib/api'
import { formatDate } from '../../lib/format'
import type { Application, ApplicationMessage } from '../../lib/types'
import { Composer, Thread } from '../../components/Thread'
import { Icon } from '../../components/Icon'
import { LinkCode } from '../../components/LinkCode'
import { Attachments } from '../../components/Attachments'
import { NicknameForm } from '../../components/NicknameForm'
import { TelegramConnect } from '../../components/TelegramConnect'
import { ApplicationFields, draftReady, emptyDraft, type ApplicationDraft } from '../../components/ApplicationFields'
import dwLogo from '../../assets/brand/dw.webp'

const ext = { target: '_blank', rel: 'noreferrer' }

// Простая оболочка для экранов «до кабинета»
function GateShell({ children }: { children: ReactNode }) {
  const { profile, signOut } = useAuth()
  return (
    <div className="gate">
      <header className="gate__bar">
        <Link to="/" className="sidebar__brand">
          <img src={dwLogo} alt="" width={39} height={25} />
          <span>{SITE.name}</span>
        </Link>
        <div className="gate__user">
          {profile && <span className="muted small">{profile.nickname}</span>}
          <button className="btn btn--small" onClick={signOut}>
            <Icon name="logout" size={14} /> Выйти
          </button>
        </div>
      </header>
      <main className="gate__main route">{children}</main>
    </div>
  )
}

function WhileWaiting() {
  return (
    <div className="gate__links">
      <Link to="/rules" className="btn btn--small">
        <Icon name="scroll" size={14} /> Конституция
      </Link>
      <a href={SITE.modpack.url} className="btn btn--small" {...ext}>
        <Icon name="download" size={14} /> Сборка
      </a>
      <a href={SITE.links.discord} className="btn btn--small" {...ext}>
        <Icon name="discord" size={14} /> Discord
      </a>
    </div>
  )
}

function ApplicationSummary({ app }: { app: Application }) {
  return (
    <div className="app-summary">
      <div>
        <h3>Откуда узнал и планы</h3>
        <p>{app.plans}</p>
      </div>
      <div>
        <h3>О себе</h3>
        <p>{app.about}</p>
      </div>
      <Attachments urls={app.attachments} />
      <p className="muted small">Отправлена {formatDate(app.updated_at)}</p>
    </div>
  )
}

const STATUS_VIEW = {
  pending: { tag: 'На рассмотрении', cls: 'tag--gold', icon: 'mail' as const },
  question: { tag: 'Нужен твой ответ', cls: 'tag--red', icon: 'chat' as const },
  rejected: { tag: 'Отклонена', cls: 'tag--red', icon: 'ban' as const },
  approved: { tag: 'Одобрена', cls: 'tag--green', icon: 'mail' as const },
}

/** Экран для тех, чья заявка ещё не одобрена (или кто заблокирован) */
export function ApplicationGate() {
  const { userId, profile, refreshProfile } = useAuth()
  const [app, setApp] = useState<Application | null | undefined>(undefined)
  const [messages, setMessages] = useState<ApplicationMessage[]>([])
  // момент, после которого сообщения считаются новыми (фиксируем при первом открытии)
  const [seenAt, setSeenAt] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ApplicationDraft>(emptyDraft)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!userId) return
    const a = await getMyApplication(userId)
    setApp(a)
    setMessages(a ? await listMessages(a.id) : [])
    if (a) setSeenAt((prev) => prev ?? a.player_seen_at)
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  // заявку могут одобрить или задать вопрос в любой момент — проверяем раз в 20 секунд
  useEffect(() => {
    const t = setInterval(() => {
      load()
      refreshProfile()
    }, 20_000)
    return () => clearInterval(t)
  }, [load, refreshProfile])

  // новые сообщения: число во вкладке браузера, затем отмечаем прочитанными
  const unread = messages.filter((m) => m.from_admin && seenAt && m.created_at > seenAt).length
  const lastAdminMsg = messages.filter((m) => m.from_admin).at(-1)?.created_at
  useEffect(() => {
    document.title = unread ? `(${unread}) Новое сообщение — DreamWorld` : 'DreamWorld — твой второй дом!'
    return () => {
      document.title = 'DreamWorld — твой второй дом!'
    }
  }, [unread])
  useEffect(() => {
    if (userId && app && lastAdminMsg && lastAdminMsg > app.player_seen_at) markApplicationSeen(userId)
  }, [userId, app, lastAdminMsg])

  if (!profile || app === undefined) return <div className="app-loading">Загрузка…</div>

  const startEdit = () => {
    setDraft({ plans: app?.plans ?? '', about: app?.about ?? '', files: [], keep: app?.attachments ?? [], agree: true })
    setEditing(true)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!draftReady(draft)) return
    setError('')
    setBusy(true)
    try {
      await submitApplication(profile.id, {
        plans: draft.plans.trim(),
        about: draft.about.trim(),
        files: draft.files,
        keep: draft.keep,
      })
      await Promise.all([load(), refreshProfile()])
      setEditing(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (profile.status === 'banned') {
    return (
      <GateShell>
        <div className="panel gate__card gate__card--red">
          <span className="tag tag--red">Доступ закрыт</span>
          <h1>Аккаунт заблокирован</h1>
          {profile.ban_reason && (
            <div className="review-comment">
              <span className="muted small">Причина</span>
              <p>{profile.ban_reason}</p>
            </div>
          )}
          <p className="muted">
            Если считаешь, что это ошибка, напиши администрации —{' '}
            <a href={SITE.contact.url} {...ext}>
              {SITE.contact.label}
            </a>
            .
          </p>
        </div>
      </GateShell>
    )
  }

  // форма: заявки нет вовсе, либо игрок решил её исправить
  if (!app || editing) {
    return (
      <GateShell>
        <div className="panel gate__card">
          <h1>{app ? 'Изменить заявку' : 'Заполни заявку'}</h1>
          <p className="muted">
            {app
              ? 'Исправь ответы и отправь заявку снова — администрация получит уведомление.'
              : 'Чтобы попасть на сервер, расскажи немного о себе. Заявку рассмотрит администрация.'}
          </p>
          <form className="form" onSubmit={submit}>
            <ApplicationFields value={draft} onChange={setDraft} />
            {error && <div className="alert alert--error">{error}</div>}
            <div className="form__row">
              <button className="btn btn--primary" disabled={busy || !draftReady(draft)}>
                {busy ? 'Отправляем…' : 'Отправить заявку'}
              </button>
              {app && (
                <button type="button" className="btn" onClick={() => setEditing(false)}>
                  Отмена
                </button>
              )}
            </div>
          </form>
        </div>
      </GateShell>
    )
  }

  const view = STATUS_VIEW[app.status]
  const rejected = app.status === 'rejected'
  const question = app.status === 'question'
  const canWrite = app.status === 'pending' || question

  return (
    <GateShell>
      <div className={`panel gate__card ${rejected || question ? 'gate__card--red' : ''}`}>
        <div className="gate__status">
          <span className={`gate__icon ${rejected || question ? 'is-red' : ''}`}>
            <Icon name={view.icon} size={26} />
          </span>
          <div>
            <span className={`tag ${view.cls}`}>{view.tag}</span>
            <h1>
              {rejected
                ? 'Заявка отклонена'
                : question
                  ? 'У администрации есть вопрос'
                  : `Спасибо, ${profile.nickname}!`}
            </h1>
          </div>
        </div>
        <p className="muted">
          {rejected
            ? 'Посмотри сообщение администрации ниже. Ты можешь исправить заявку и отправить её снова.'
            : question
              ? 'Ответь в переписке ниже — после этого заявку рассмотрят дальше.'
              : 'Заявка отправлена и ждёт проверки. Если у администрации появятся вопросы, они придут сюда — загляни на сайт чуть позже. Как только заявку одобрят, здесь откроется кабинет игрока.'}
        </p>

        {!rejected && <TelegramConnect compact />}

        <section className="gate__chat">
          <h2>
            Переписка с администрацией {unread > 0 && <b className="seg__badge">{unread}</b>}
          </h2>
          {messages.length > 0 ? (
            <Thread messages={messages} viewer="player" nickname={profile.nickname} unreadAfter={seenAt ?? undefined} />
          ) : (
            <p className="muted small gate__empty">Сообщений пока нет. Если появятся вопросы — ты увидишь их здесь.</p>
          )}
          {canWrite && (
            <Composer
              placeholder={question ? 'Твой ответ' : 'Написать администрации'}
              label={question ? 'Ответить' : 'Отправить'}
              onSend={async (text) => {
                await replyApplication(profile.id, text)
                await load()
              }}
            />
          )}
        </section>

        <details className="gate__details">
          <summary>Твоя заявка</summary>
          <ApplicationSummary app={app} />
        </details>
        <details className="gate__details">
          <summary>Ник: {profile.nickname} — исправить, если ошибся</summary>
          <div className="gate__nick">
            <NicknameForm />
          </div>
        </details>

        <div className="form__row">
          <button className={`btn ${rejected ? 'btn--primary' : ''}`} onClick={startEdit}>
            {rejected ? 'Исправить и отправить снова' : 'Изменить заявку'}
          </button>
        </div>
      </div>

      {!rejected && (
        <div className="gate__wait">
          <p className="muted small">Пока ждёшь — прочитай правила, установи сборку и заходи к нам в Discord:</p>
          <WhileWaiting />
        </div>
      )}
    </GateShell>
  )
}

/** Экран привязки к игре — включается настройкой SITE.requireLink */
export function LinkGate() {
  return (
    <GateShell>
      <div className="panel gate__card">
        <div className="gate__status">
          <span className="gate__icon">
            <Icon name="pick" size={26} />
          </span>
          <div>
            <span className="tag tag--gold">Последний шаг</span>
            <h1>Подтверди аккаунт в игре</h1>
          </div>
        </div>
        <p className="muted">
          Заявка одобрена! Осталось связать сайт с игрой: получи код, зайди на сервер и введи команду в чат. Кабинет
          откроется автоматически.
        </p>
        <LinkCode />
      </div>
    </GateShell>
  )
}
