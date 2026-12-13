import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SITE } from '../../config'
import { useAuth } from '../../lib/auth'
import { getMyApplication, submitApplication } from '../../lib/api'
import { formatDate } from '../../lib/format'
import type { Application } from '../../lib/types'
import { Icon } from '../../components/Icon'
import { LinkCode } from '../../components/LinkCode'
import { ApplicationFields, emptyDraft, validateDraft, type ApplicationDraft } from '../../components/ApplicationFields'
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
      {app.screenshots.length > 0 && (
        <div className="app-summary__shots">
          {app.screenshots.map((s) => (
            <a key={s} href={s} {...ext}>
              <img src={s} alt="" loading="lazy" />
            </a>
          ))}
        </div>
      )}
      <p className="muted small">Отправлена {formatDate(app.updated_at)}</p>
    </div>
  )
}

/** Экран для тех, чья заявка ещё не одобрена (или кто заблокирован) */
export function ApplicationGate() {
  const { userId, profile, refreshProfile } = useAuth()
  const [app, setApp] = useState<Application | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ApplicationDraft>(emptyDraft)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!userId) return
    setApp(await getMyApplication(userId))
  }, [userId])

  useEffect(() => {
    load()
  }, [load])

  // заявку могут одобрить в любой момент — проверяем раз в 30 секунд
  useEffect(() => {
    const t = setInterval(refreshProfile, 30_000)
    return () => clearInterval(t)
  }, [refreshProfile])

  if (!profile || app === undefined) return <div className="app-loading">Загрузка…</div>

  const startEdit = () => {
    setDraft({ plans: app?.plans ?? '', about: app?.about ?? '', files: [], keep: app?.screenshots ?? [], agree: true })
    setEditing(true)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const bad = validateDraft(draft)
    if (bad) return setError(bad)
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
        <div className="panel gate__card">
          <span className="tag tag--red">Доступ закрыт</span>
          <h1>Аккаунт заблокирован</h1>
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
              ? 'Исправь ответы и отправь заявку снова — администрация увидит её как новую.'
              : 'Чтобы попасть на сервер, расскажи немного о себе. Заявку рассмотрит администрация.'}
          </p>
          <form className="form" onSubmit={submit}>
            <ApplicationFields value={draft} onChange={setDraft} />
            {error && <div className="alert alert--error">{error}</div>}
            <div className="form__row">
              <button className="btn btn--primary" disabled={busy}>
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

  const rejected = app.status === 'rejected'
  return (
    <GateShell>
      <div className={`panel gate__card ${rejected ? 'gate__card--red' : ''}`}>
        <div className="gate__status">
          <span className={`gate__icon ${rejected ? 'is-red' : ''}`}>
            <Icon name={rejected ? 'ban' : 'mail'} size={26} />
          </span>
          <div>
            <span className={`tag ${rejected ? 'tag--red' : 'tag--gold'}`}>{rejected ? 'Отклонена' : 'На рассмотрении'}</span>
            <h1>{rejected ? 'Заявка отклонена' : `Спасибо, ${profile.nickname}!`}</h1>
          </div>
        </div>
        {rejected ? (
          <>
            {app.review_comment ? (
              <div className="review-comment">
                <span className="muted small">Комментарий администрации</span>
                <p>{app.review_comment}</p>
              </div>
            ) : null}
            <p className="muted">Ты можешь исправить заявку и отправить её снова.</p>
          </>
        ) : (
          <p className="muted">
            Заявка отправлена и ждёт проверки. Администрация рассмотрит её в ближайшее время — как только её одобрят,
            здесь откроется кабинет игрока.
          </p>
        )}

        <details className="gate__details" open={rejected}>
          <summary>Твоя заявка</summary>
          <ApplicationSummary app={app} />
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
