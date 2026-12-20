import { useState, type FormEvent } from 'react'
import { useAuth } from '../../lib/auth'
import { deleteCity, registerCity, setMyCity, updateCity, type City } from '../../lib/cities'
import type { Profile } from '../../lib/types'
import { Icon } from '../Icon'

type Msg = { ok: boolean; text: string } | null
const coord = (v: string) => (v.trim() === '' ? null : Math.trunc(Number(v)))
const badCoord = (v: string) => v.trim() !== '' && !/^-?\d{1,8}$/.test(v.trim())

/** Город игрока: поселиться, переехать, зарегистрировать свой */
export function CityPanel({ me, cities, reload }: { me: Profile; cities: City[]; reload: () => Promise<void> }) {
  const { refreshProfile } = useAuth()
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(false)
  const [pick, setPick] = useState('')
  const approved = cities.filter((c) => c.status === 'approved')
  const current = approved.find((c) => c.id === me.city_id) ?? null
  const mayorOf = current?.is_mine ? current : null
  const requests = cities.filter((c) => c.is_mine && c.status !== 'approved')
  const pending = requests.some((c) => c.status === 'pending')

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      await Promise.all([reload(), refreshProfile()])
      setMsg({ ok: true, text: ok })
      return true
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
      return false
    } finally {
      setBusy(false)
    }
  }

  if (me.status !== 'approved')
    return (
      <section className="panel pf-card">
        <h2>Город</h2>
        <p className="muted small">Поселиться в городе или зарегистрировать свой можно после одобрения заявки на сервер.</p>
      </section>
    )

  return (
    <section className="panel pf-card city-panel">
      <h2>Город</h2>
      {current ? (
        <div className="city-now">
          <Icon name="home" size={18} />
          <div>
            <b>{current.name}</b>
            <small className="muted">
              {mayorOf ? 'Ты мэр' : `Мэр: ${current.mayor ?? '—'}`} · жителей: {current.residents}
            </small>
          </div>
          {!mayorOf && (
            <button className="btn btn--small" disabled={busy} onClick={() => run(() => setMyCity(me, null), 'Ты выписался из города')}>
              Выписаться
            </button>
          )}
        </div>
      ) : (
        <p className="muted small">Ты пока не живёшь ни в одном городе.</p>
      )}

      {approved.filter((c) => c.id !== current?.id).length > 0 && !mayorOf && (
        <div className="city-pick">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Выбери город">
            <option value="">{current ? 'Переехать в…' : 'Выбери город…'}</option>
            {approved
              .filter((c) => c.id !== current?.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} — жителей: {c.residents}
                </option>
              ))}
          </select>
          <button
            className="btn btn--small"
            disabled={!pick || busy}
            onClick={async () => {
              if (await run(() => setMyCity(me, pick), 'Добро пожаловать в город!')) setPick('')
            }}
          >
            {current ? 'Переехать' : 'Поселиться'}
          </button>
        </div>
      )}

      {mayorOf && <MayorEditor city={mayorOf} run={run} busy={busy} />}

      {requests.map((c) => (
        <div key={c.id} className={`city-req city-req--${c.status}`}>
          <div>
            <b>{c.name}</b>
            <small>
              {c.status === 'pending' ? 'Заявка ждёт проверки администрацией' : `Отклонена${c.reject_reason ? `: ${c.reject_reason}` : ''}`}
            </small>
          </div>
          <button
            className="btn btn--small"
            disabled={busy}
            onClick={() => run(() => deleteCity(c.id), c.status === 'pending' ? 'Заявка отозвана' : 'Убрано')}
          >
            {c.status === 'pending' ? 'Отозвать' : 'Убрать'}
          </button>
        </div>
      ))}

      {msg && <div className={`alert ${msg.ok ? 'alert--ok' : 'alert--error'}`}>{msg.text}</div>}

      {form ? (
        <RegisterForm me={me} onDone={() => setForm(false)} run={run} busy={busy} />
      ) : (
        !mayorOf &&
        !pending && (
          <button className="btn btn--primary btn--small city-new" onClick={() => setForm(true)}>
            <Icon name="home" size={14} /> Зарегистрировать город
          </button>
        )
      )}
    </section>
  )
}

type Run = (fn: () => Promise<unknown>, ok: string) => Promise<boolean>

function RegisterForm({ me, onDone, run, busy }: { me: Profile; onDone: () => void; run: Run; busy: boolean }) {
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [x, setX] = useState('')
  const [z, setZ] = useState('')
  const bad = badCoord(x) || badCoord(z)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (await run(() => registerCity(me, name, desc, coord(x), coord(z)), 'Заявка отправлена — администрация скоро её проверит')) onDone()
  }
  return (
    <form className="city-form" onSubmit={submit}>
      <p className="muted small">
        После проверки администрацией ты станешь мэром, а другие игроки смогут поселиться в твоём городе. Позже города
        появятся на карте Незера.
      </p>
      <label className="field">
        <span>Название</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="Например: Мельница" required />
      </label>
      <label className="field">
        <span>Пара слов о городе</span>
        <textarea rows={2} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Чем живёт город, кого ждёте" />
      </label>
      <div className="pf-two">
        <label className="field">
          <span>Координата X</span>
          <input inputMode="numeric" value={x} onChange={(e) => setX(e.target.value)} placeholder="необязательно" />
        </label>
        <label className="field">
          <span>Координата Z</span>
          <input inputMode="numeric" value={z} onChange={(e) => setZ(e.target.value)} placeholder="необязательно" />
        </label>
      </div>
      {bad && <small className="field__bad">Координаты — целые числа, например -340</small>}
      <div className="pf-actions">
        <button className="btn btn--primary btn--small" disabled={busy || bad || name.trim().length < 2}>
          Отправить заявку
        </button>
        <button type="button" className="btn btn--small" onClick={onDone}>
          Отмена
        </button>
      </div>
    </form>
  )
}

function MayorEditor({ city, run, busy }: { city: City; run: Run; busy: boolean }) {
  const [desc, setDesc] = useState(city.description ?? '')
  const [x, setX] = useState(city.x?.toString() ?? '')
  const [z, setZ] = useState(city.z?.toString() ?? '')
  const bad = badCoord(x) || badCoord(z)
  const changed = desc !== (city.description ?? '') || x !== (city.x?.toString() ?? '') || z !== (city.z?.toString() ?? '')
  return (
    <form
      className="city-form"
      onSubmit={(e) => {
        e.preventDefault()
        run(() => updateCity(city.id, { description: desc, x: coord(x), z: coord(z) }), 'Город обновлён')
      }}
    >
      <label className="field">
        <span>Описание города</span>
        <textarea rows={2} maxLength={500} value={desc} onChange={(e) => setDesc(e.target.value)} />
      </label>
      <div className="pf-two">
        <label className="field">
          <span>X</span>
          <input inputMode="numeric" value={x} onChange={(e) => setX(e.target.value)} />
        </label>
        <label className="field">
          <span>Z</span>
          <input inputMode="numeric" value={z} onChange={(e) => setZ(e.target.value)} />
        </label>
      </div>
      <div className="pf-actions">
        <button className="btn btn--small" disabled={busy || bad || !changed}>
          Сохранить город
        </button>
      </div>
    </form>
  )
}
