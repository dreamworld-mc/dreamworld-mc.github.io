import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { deleteCity, listCities, reviewCity, updateCity, type City } from '../../lib/cities'
import { formatDate } from '../../lib/format'
import type { Profile } from '../../lib/types'
import { confirmDialog } from '../Confirm'
import { Icon } from '../Icon'

/** Админ-панель → Города: заявки на регистрацию и список городов */
export function AdminCities({ me }: { me: Profile }) {
  const [cities, setCities] = useState<City[]>([])
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected'>('pending')
  const [err, setErr] = useState('')
  const reload = useCallback(async () => {
    try {
      setCities(await listCities(me))
    } catch (e) {
      setErr((e as Error).message)
    }
  }, [me])
  useEffect(() => {
    listCities(me).then(setCities).catch((e: Error) => setErr(e.message))
  }, [me])
  const count = (s: City['status']) => cities.filter((c) => c.status === s).length
  const shown = cities.filter((c) => c.status === filter)
  const LABEL = { pending: 'Новые', approved: 'Одобренные', rejected: 'Отклонённые' }

  return (
    <>
      <div className="filters">
        {(['pending', 'approved', 'rejected'] as const).map((s) => (
          <button key={s} className={`chip ${filter === s ? 'is-active' : ''}`} onClick={() => setFilter(s)}>
            {LABEL[s]} <span className="chip__count">{count(s)}</span>
          </button>
        ))}
      </div>
      {err && <div className="alert alert--error">{err}</div>}
      {shown.length === 0 ? (
        <div className="empty">
          <Icon name="home" size={28} />
          <p>{filter === 'pending' ? 'Новых заявок на город нет' : 'Здесь пока пусто'}</p>
        </div>
      ) : (
        <div className="stack">
          {shown.map((c) => (
            <CityCard key={c.id} c={c} reload={reload} />
          ))}
        </div>
      )}
    </>
  )
}

function CityCard({ c, reload }: { c: City; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [reason, setReason] = useState('')
  const [edit, setEdit] = useState(false)
  const [name, setName] = useState(c.name)
  const [mayor, setMayor] = useState(c.mayor ?? '')
  const [station, setStation] = useState(c.station ?? '')

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setErr('')
    try {
      await fn()
      await reload()
      setEdit(false)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="panel city-card">
      <header className="city-card__head">
        <div>
          <h3>{c.name}</h3>
          <small className="muted">
            {c.mayor ? (
              <>
                Мэр: <Link to={`/u/${encodeURIComponent(c.mayor)}`}>{c.mayor}</Link>
              </>
            ) : (
              'Без мэра'
            )}
            {' · '}
            {c.status === 'approved' ? `жителей: ${c.residents}` : `подана ${formatDate(c.created_at)}`}
          </small>
        </div>
        {c.x !== null && c.z !== null && (
          <span className="tag tag--outline">
            X {c.x} · Z {c.z}
          </span>
        )}
      </header>
      {c.description && <p className="city-card__desc">{c.description}</p>}
      {c.status === 'rejected' && c.reject_reason && <p className="muted small">Причина: {c.reject_reason}</p>}
      {c.station && <p className="muted small">Станция на карте Незера: {c.station}</p>}

      {c.status === 'pending' && (
        <div className="city-card__actions">
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Причина отказа (необязательно)" maxLength={300} />
          <button className="btn btn--primary btn--small" disabled={busy} onClick={() => run(() => reviewCity(c.id, true))}>
            Одобрить
          </button>
          <button className="btn btn--small btn--danger" disabled={busy} onClick={() => run(() => reviewCity(c.id, false, reason))}>
            Отклонить
          </button>
        </div>
      )}

      {c.status === 'approved' &&
        (edit ? (
          <div className="city-form">
            <div className="pf-two">
              <label className="field">
                <span>Название</span>
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} />
              </label>
              <label className="field">
                <span>Ник мэра</span>
                <input value={mayor} onChange={(e) => setMayor(e.target.value)} maxLength={16} />
              </label>
            </div>
            <label className="field">
              <span>Станция на карте Незера</span>
              <input value={station} onChange={(e) => setStation(e.target.value)} maxLength={40} placeholder="Название станции на карте Незера" />
            </label>
            <div className="pf-actions">
              <button
                className="btn btn--primary btn--small"
                disabled={busy}
                onClick={() =>
                  run(() =>
                    updateCity(c.id, {
                      ...(name.trim() !== c.name ? { name } : {}),
                      ...(mayor.trim() !== (c.mayor ?? '') ? { mayor } : {}),
                      station,
                    }),
                  )
                }
              >
                Сохранить
              </button>
              <button className="btn btn--small" onClick={() => setEdit(false)}>
                Отмена
              </button>
            </div>
          </div>
        ) : (
          <div className="pf-actions">
            <button className="btn btn--small" onClick={() => setEdit(true)}>
              Изменить
            </button>
            <button
              className="btn btn--small btn--danger"
              disabled={busy}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Удалить город «${c.name}»?`,
                  text: 'Жители останутся без города. Отменить нельзя.',
                  ok: 'Удалить',
                  danger: true,
                  icon: 'trash',
                })
                if (ok) run(() => deleteCity(c.id))
              }}
            >
              Удалить
            </button>
          </div>
        ))}
      {err && <div className="alert alert--error">{err}</div>}
    </article>
  )
}
