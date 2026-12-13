import { useCallback, useEffect, useState } from 'react'
import { SITE } from '../config'
import { useAuth } from '../lib/auth'
import { isDemo } from '../lib/supabase'
import { createTelegramLink, getMyTelegram, telegramUnlink, type TelegramLink } from '../lib/api'
import { Icon } from './Icon'

/** Кнопка «Получать уведомления в Telegram»: одна ссылка на бота с кодом, дальше игрок жмёт Start */
export function TelegramConnect({ compact }: { compact?: boolean }) {
  const { userId } = useAuth()
  const [link, setLink] = useState<TelegramLink | null | undefined>(undefined)
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (userId) setLink(await getMyTelegram(userId))
  }, [userId])
  useEffect(() => {
    load()
  }, [load])

  // пока игрок в Telegram — проверяем, нажал ли он Start
  useEffect(() => {
    if (!url || link) return
    const t = setInterval(load, 3000)
    const stop = setTimeout(() => clearInterval(t), 15 * 60_000)
    return () => {
      clearInterval(t)
      clearTimeout(stop)
    }
  }, [url, link, load])

  if (isDemo || link === undefined) return null

  if (link) {
    return (
      <div className={`tg ${compact ? 'tg--compact' : ''}`}>
        <span className="tg__icon is-on">
          <Icon name="telegram" size={20} />
        </span>
        <div className="tg__text">
          <b>Уведомления в Telegram включены</b>
          <small className="muted">
            {link.username ? `@${link.username} · ` : ''}бот @{SITE.telegramBot}
          </small>
        </div>
        <button
          className="btn btn--small"
          onClick={async () => {
            await telegramUnlink()
            setUrl('')
            load()
          }}
        >
          Отключить
        </button>
      </div>
    )
  }

  const prepare = async () => {
    setError('')
    try {
      setUrl(await createTelegramLink(SITE.telegramBot))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <div className={`tg ${compact ? 'tg--compact' : ''}`}>
      <span className="tg__icon">
        <Icon name="telegram" size={20} />
      </span>
      <div className="tg__text">
        <b>Уведомления в Telegram</b>
        <small className="muted">
          {url ? 'Открой бота и нажми «Старт» — страница обновится сама.' : 'Бот напишет, когда появится вопрос или решение по заявке.'}
        </small>
      </div>
      {url ? (
        <a className="btn btn--primary btn--small" href={url} target="_blank" rel="noreferrer">
          Открыть бота
        </a>
      ) : (
        <button className="btn btn--primary btn--small" onClick={prepare}>
          Подключить
        </button>
      )}
      {error && <div className="alert alert--error tg__error">{error}</div>}
    </div>
  )
}
