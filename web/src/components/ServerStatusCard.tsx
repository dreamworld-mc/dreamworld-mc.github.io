import { SITE } from '../config'
import { useServerStatus } from '../lib/useServerStatus'
import { headUrl } from '../lib/format'

export function ServerStatusCard() {
  const { status, error } = useServerStatus(SITE.serverIp)

  const state = error ? 'unknown' : !status ? 'loading' : status.online ? 'online' : 'offline'
  const label = {
    unknown: 'Нет данных',
    loading: 'Проверяем…',
    online: 'Онлайн',
    offline: 'Оффлайн',
  }[state]

  return (
    <div className="panel status-card">
      <div className="status-card__row">
        <span className={`dot dot--${state}`} />
        <span className="pixel">{label}</span>
        {status?.online && (
          <span className="status-card__count">
            {status.players} / {status.max}
          </span>
        )}
      </div>
      {status?.online && status.names.length > 0 && (
        <div className="status-card__heads">
          {status.names.slice(0, 12).map((n) => (
            <img key={n} src={headUrl(n, 32)} alt={n} title={n} width={28} height={28} />
          ))}
        </div>
      )}
      {status?.online && status.names.length === 0 && status.players === 0 && (
        <p className="muted small">Сейчас никого нет — самое время зайти первым!</p>
      )}
    </div>
  )
}
